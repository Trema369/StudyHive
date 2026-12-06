using backend.Controllers;
using SurrealDb.Net.Models;

public class DbScript : Record
{
    public string? userId { get; set; }
    public string? name { get; set; }
    public string? description { get; set; }
    public string? code { get; set; }
    public string? shareCode { get; set; }
    public string? createdAt { get; set; }
    public string? language { get; set; }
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
            language = this.language ?? "calibre",
            id = this.Id?.DeserializeId<string>(),
        };
    }
}
