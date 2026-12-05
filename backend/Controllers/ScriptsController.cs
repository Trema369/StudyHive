using Microsoft.AspNetCore.Mvc;
using SurrealDb.Net;
using SurrealDb.Net.Models;

namespace backend.Controllers;

[ApiController]
[Route("api/[controller]")]
public class ScriptsController : ControllerBase
{
    private readonly ISurrealDbClient _db;

    public ScriptsController(ISurrealDbClient db)
    {
        _db = db;
    }

    [HttpGet("user/{userId}")]
    public async Task<ActionResult<List<Script>>> GetUserScripts(string userId)
    {
        var result = await _db.Query(
            $"SELECT * FROM script WHERE userId = {userId} ORDER BY createdAt DESC;"
        );

        var scripts = result.GetValue<List<DbScript>>(0);
        return Ok(scripts?.Select((x) => x.ToBase()).ToList() ?? new List<Script>());
    }

    [HttpGet("public")]
    public async Task<ActionResult<List<Script>>> GetPublic()
    {
        var result = await _db.Query(
            $"SELECT * FROM script WHERE published = true ORDER BY createdAt DESC LIMIT 100;"
        );

        var scripts = result.GetValue<List<DbScript>>(0);
        return Ok(scripts?.Select((x) => x.ToBase()).ToList() ?? new List<Script>());
    }

    [HttpGet("search")]
    public async Task<ActionResult<List<Script>>> Search([FromQuery] string? q)
    {
        var term = (q ?? "").Trim();
        if (term.Length == 0) return Ok(new List<Script>());
        
        var result = await _db.Query(
            $"SELECT * FROM script WHERE name CONTAINS {term} OR description CONTAINS {term} OR code CONTAINS {term} ORDER BY createdAt DESC LIMIT 50;"
        );

        var scripts = result.GetValue<List<DbScript>>(0);
        return Ok(scripts?.Select((x) => x.ToBase()).ToList() ?? new List<Script>());
    }

    [HttpGet("code/{shareCode}")]
    public async Task<ActionResult<Script>> GetByShareCode(string shareCode)
    {
        var result = await _db.Query(
            $"SELECT * FROM script WHERE shareCode = {shareCode} LIMIT 1;"
        );

        var script = result.GetValue<List<DbScript>>(0)?.FirstOrDefault();
        
        if (script is null)
            return NotFound(new { message = "Script not found" });
        
        return Ok(script.ToBase());
    }

    [HttpPost]
    public async Task<ActionResult<Script>> Create([FromBody] SaveScriptRequest req)
    {
        if (
            string.IsNullOrWhiteSpace(req.userId)
            || string.IsNullOrWhiteSpace(req.name)
            || string.IsNullOrWhiteSpace(req.code)
        )
        {
            return BadRequest(
                new { message = "userId, name and code are required" }
            );
        }

        var script = new DbScript
        {
            userId = req.userId.Trim(),
            name = req.name.Trim(),
            description = req.description?.Trim() ?? "",
            code = req.code,
            shareCode = Guid.NewGuid().ToString("N")[..10].ToUpperInvariant(),
            createdAt = DateTime.UtcNow.ToString("O"),
            published = req.published ?? false,
        };

        var created = await _db.Create("script", script);
        return Ok((created ?? script).ToBase());
    }

    [HttpPatch("{id}")]
    public async Task<ActionResult<Script>> Update(
        string id,
        [FromBody] UpdateScriptRequest req
    )
    {
        var existing = await _db.Select<DbScript>(("script", id));
        if (existing is null)
            return NotFound(new { message = "Script not found" });

        if (req.name is not null) existing.name = req.name.Trim();
        if (req.published.HasValue) existing.published = req.published.Value;

        var updated = await _db.Update(existing);
        return Ok((updated ?? existing).ToBase());
    }

    [HttpDelete("{id}")]
    public async Task<ActionResult> Delete(string id)
    {
        await _db.Delete(("script", id));
        return Ok();
    }
}

public class DbScript : Record
{
    public string? userId { get; set; }
    public string? name { get; set; }
    public string? description { get; set; }
    public string? code { get; set; }
    public string? shareCode { get; set; }
    public string? createdAt { get; set; }
    public bool? published { get; set; }

    public DbScript() { }

    public Script ToBase()
    {
        return new Script
        {
            userId = this.userId,
            name = this.name,
            description = this.description,
            code = this.code,
            shareCode = this.shareCode,
            createdAt = this.createdAt,
            published = this.published ?? false,
            id = this.Id?.DeserializeId<string>(),
        };
    }
}

public class Script
{
    public string? id { get; set; }
    public string? userId { get; set; }
    public string? name { get; set; }
    public string? description { get; set; }
    public string? code { get; set; }
    public string? shareCode { get; set; }
    public string? createdAt { get; set; }
    public bool published { get; set; }
}

public class SaveScriptRequest
{
    public string? userId { get; set; }
    public string? name { get; set; }
    public string? description { get; set; }
    public string? code { get; set; }
    public bool? published { get; set; }
}

public class UpdateScriptRequest
{
    public string? name { get; set; }
    public bool? published { get; set; }
}
