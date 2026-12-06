using backend.Hubs;
using backend.Shared.Models;
using Microsoft.AspNetCore.Mvc;
using System.Diagnostics;
using System.Text;
using System.Text.RegularExpressions;

namespace backend.Controllers;

[ApiController]
[Route("api/[controller]")]
public class CodeController : ControllerBase
{
    private static readonly bool calibreInstalled = IsInstalled("calibre");
    private static readonly bool pythonInstalled = IsInstalled("python3");

    private const string BundledDocsArchive = "calibre-docs.tar.gz";
    private static readonly TimeSpan RunTimeout = TimeSpan.FromSeconds(15);

    private static string? _docsContext;
    private static readonly object DocsLock = new();

    private readonly AppHub _appHub;

    public CodeController(AppHub appHub)
    {
        _appHub = appHub;
    }

    [HttpGet("status")]
    public ActionResult<object> Status() =>
        Ok(new { calibreInstalled });

    [HttpPost("run")]
    public async Task<ActionResult<object>> Run([FromBody] CodeRunRequest req)
    {
        var code = req.code ?? "";
        var isCalibre = (req.language ?? "calibre") == "calibre";
        if (string.IsNullOrWhiteSpace(code))
        {
            return BadRequest(new { error = "code is required" });
        }

        if (!calibreInstalled && isCalibre)
        {
            return StatusCode(500, new
            {
                error = "calibre is not installed on this machine.",
            });
        }

        if (!pythonInstalled && !isCalibre)
        {
            return StatusCode(500, new
            {
                error = "python is not installed on this machine.",
            });
        }


        var path = Path.Combine(
            Path.GetTempPath(),
            $"{Guid.NewGuid():N}" + ((isCalibre) ? ".cal" : ".py")
        );

        await System.IO.File.WriteAllTextAsync(path, code);

        try
        {
            var psi = new ProcessStartInfo
            {
                FileName = (isCalibre) ? "calibre" : "python3",
                Arguments = (isCalibre) ? $"run --backend jit \"{path}\"" : path,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                UseShellExecute = false,
                CreateNoWindow = true,
            };

            using var proc = Process.Start(psi)!;
            var stdoutTask = proc.StandardOutput.ReadToEndAsync();
            var stderrTask = proc.StandardError.ReadToEndAsync();

            var exited = proc.WaitForExit((int)RunTimeout.TotalMilliseconds);
            if (!exited)
            {
                try { proc.Kill(entireProcessTree: true); } catch { }
                return Ok(new
                {
                    ok = false,
                    timedOut = true,
                    output = StripAnsi(await stdoutTask),
                    error = "Execution timed out after 15 seconds.",
                    exitCode = -1,
                });
            }

            var stdout = StripAnsi(await stdoutTask);
            var stderr = StripAnsi(await stderrTask);

            return Ok(new
            {
                ok = proc.ExitCode == 0,
                timedOut = false,
                output = stdout,
                error = stderr,
                exitCode = proc.ExitCode,
            });
        }
        finally
        {
            try { System.IO.File.Delete(path); } catch { }
        }
    }

    [HttpPost("ai")]
    public async Task<ActionResult<object>> Ai([FromBody] CodeAiRequest req)
    {
        var code = req.code ?? "";
        var history = req.messages ?? new List<CodeChatMessage>();

        var msgs = new List<Message>();

        if (history.Count <= 1)
        {
            msgs.Add(
                new Message
                {
                    userId = "User",
                    text = BuildContextMessage(req.language, code),
                    date = DateTime.Now,
                }
            );
        }

        foreach (var m in history.TakeLast(20))
        {
            msgs.Add(
                new Message
                {
                    userId = m.role == "assistant" ? "AI" : "User",
                    text = m.text ?? "",
                    date = DateTime.Now,
                }
            );
        }

        if (msgs.Count == 0 || msgs[^1].userId == "AI")
        {
            msgs.Add(
                new Message
                {
                    userId = "User",
                    text = "Hello!",
                    date = DateTime.Now,
                }
            );
        }

        var last = msgs[^1];
        last.text =
            (last.text ?? "no message")
            + "\n\n(Current editor contents:\n```cal\n"
            + code
            + "\n```\nPlease answer my latest message above.)";

        var res = await _appHub.GetAIResponse(
            string.IsNullOrWhiteSpace(req.model) ? "caimex" : req.model.Trim(),
            msgs
        );

        return Ok(new { text = res?.text?.Trim() ?? "" });
    }

    private static bool IsInstalled(string program)
    {
        var startInfo = new ProcessStartInfo
        {
            FileName = program,
            Arguments = "--version",
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true
        };

        try
        {
            using var process = Process.Start(startInfo);
            if (process is null)
                return false;

            process.WaitForExit(3000);

            return process.ExitCode == 0;
        }
        catch {
            return false;
        }
    }

    private static string BuildContextMessage(string language, string code)
    {
        var sb = new StringBuilder();
        
        sb.AppendLine(
            "You are a helpful programming assistant inside StudyHive's "
            + language
            + " playground."
            + "You will help the user write and understand small single-file Calibre scripts.\n"
        );

        if (language == "calibre") {
            var docs = GetDocsContext();
            if (!string.IsNullOrEmpty(docs))
            {
                sb.AppendLine("Language reference (from the official Calibre docs):");
                sb.AppendLine(docs);
                sb.AppendLine();
            }
        }

        sb.AppendLine("The user's starting code:");
        sb.AppendLine("```");
        sb.AppendLine(language == "calibre" ? "cal" : "py");
        sb.AppendLine(code);
        sb.AppendLine("```");
        return sb.ToString();
    }

    private static string? ResolveDocsDir()
    {
        var envDir = Environment.GetEnvironmentVariable("CALIBRE_DOCS");
        if (!string.IsNullOrWhiteSpace(envDir) && Directory.Exists(envDir))
        {
            return envDir;
        }

        foreach (
            var candidate in new[]
            {
                Path.Combine(AppContext.BaseDirectory, BundledDocsArchive),
                Path.Combine(Directory.GetCurrentDirectory(), BundledDocsArchive),
                Path.Combine("..", BundledDocsArchive),
            }
        )
        {
            if (!System.IO.File.Exists(candidate)) continue;
            try
            {
                return ExtractDocsArchive(candidate);
            }
            catch
            {}
        }

        return null;
    }

    private static string ExtractDocsArchive(string archivePath)
    {
        var dest = Path.Combine(
            Path.GetTempPath(),
            "studyhive-calibre-docs"
        );

        Directory.CreateDirectory(dest);

        var fs = System.IO.File.OpenRead(archivePath);

        var gzip = new System.IO.Compression.GZipStream(
            fs,
            System.IO.Compression.CompressionMode.Decompress
        );

        System.Formats.Tar.TarFile.ExtractToDirectory(
            gzip,
            dest,
            overwriteFiles: true
        );

        fs.Close();
        gzip.Close();

        var docsRoot = Path.Combine(dest, "docs");
        return Directory.Exists(docsRoot) ? docsRoot : dest;
    }

    private static string GetDocsContext()
    {
        lock (DocsLock)
        {
            if (_docsContext != null) return _docsContext;

            var sb = new StringBuilder();
            try
            {
                var docsDir = ResolveDocsDir();
                if (docsDir != null)
                {
                    var files = Directory
                        .EnumerateFiles(docsDir, "*.md", SearchOption.AllDirectories)
                        .Concat(
                            Directory.EnumerateFiles(
                                docsDir,
                                "*.mdx",
                                SearchOption.AllDirectories
                            )
                        )
                        .OrderBy(f => f)
                        .ToList();

                    const int MaxChars = 120_000;
                    foreach (var file in files)
                    {
                        if (sb.Length >= MaxChars) break;
                        var rel = Path.GetRelativePath(docsDir, file);
                        var content = System.IO.File.ReadAllText(file);
                        sb.AppendLine($"### {rel}");
                        sb.AppendLine(content);
                        sb.AppendLine();
                    }
                    _docsContext = sb.Length > MaxChars
                        ? sb.ToString()[..MaxChars]
                        : sb.ToString();
                }
                else
                {
                    _docsContext = "";
                }
            }
            catch
            {
                _docsContext = "";
            }
            return _docsContext;
        }
    }

    private static string StripAnsi(string s) =>
        Regex.Replace(s, @"\x1B\[[0-?]*[ -/]*[@-~]", "");
}

public class CodeRunRequest
{
    public string? code { get; set; }
    public string? language { get; set; }
}

public class CodeChatMessage
{
    public string? role { get; set; }
    public string? text { get; set; }
}

public class CodeAiRequest
{
    public string? code { get; set; }
    public string? language { get; set; }
    public string? question { get; set; }
    public string? model { get; set; }
    public List<CodeChatMessage>? messages { get; set; }
}
