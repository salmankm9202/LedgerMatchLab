using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text.Json;
using Microsoft.Data.Sqlite;

if (OperatingSystem.IsLinux())
    NativeLibrary.SetDllImportResolver(typeof(SQLitePCL.SQLite3Provider_sqlite3).Assembly,
        (name, _, _) => name == "sqlite3" ? NativeLibrary.Load("libsqlite3.so.0") : IntPtr.Zero);
SQLitePCL.raw.SetProvider(new SQLitePCL.SQLite3Provider_sqlite3());

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.ConfigureKestrel(o => o.Limits.MaxRequestBodySize = 600_000);
var app = builder.Build();
var connection = new SqliteConnectionStringBuilder {
    DataSource = builder.Configuration["REPORT_DB"] ?? "reports.db"
}.ToString();
var workers = new SemaphoreSlim(2);

SqliteConnection Open()
{
    var db = new SqliteConnection(connection);
    db.Open();
    return db;
}
using (var db = Open())
{
    using var init = db.CreateCommand();
    init.CommandText = """
        PRAGMA journal_mode=WAL;
        CREATE TABLE IF NOT EXISTS reports(
          id INTEGER PRIMARY KEY, created TEXT DEFAULT CURRENT_TIMESTAMP,
          setting REAL NOT NULL, result TEXT NOT NULL
        );
        """;
    init.ExecuteNonQuery();
}
app.MapGet("/", () => Results.File(Path.GetFullPath("index.html"), "text/html"));
app.MapGet("/sample.csv", () => Results.File(Path.GetFullPath("sample.csv"), "text/csv", "sample.csv"));
app.MapGet("/api/reports", () =>
{
    using var db = Open();
    using var cmd = db.CreateCommand();
    cmd.CommandText = "SELECT id,created,setting FROM reports ORDER BY id DESC LIMIT 30";
    using var rows = cmd.ExecuteReader();
    var items = new List<object>();
    while (rows.Read())
        items.Add(new { id = rows.GetInt64(0), utc = rows.GetString(1), setting = rows.GetDouble(2) });
    return Results.Ok(items);
});
app.MapGet("/api/reports/{id:long}", (long id, bool? download) =>
{
    using var db = Open();
    using var cmd = db.CreateCommand();
    cmd.CommandText = "SELECT result FROM reports WHERE id=$id";
    cmd.Parameters.AddWithValue("$id", id);
    if (cmd.ExecuteScalar() is not string json) return Results.NotFound();
    return download == true ? Results.File(System.Text.Encoding.UTF8.GetBytes(json),
        "application/json", $"report-{id}.json") : Results.Text(json, "application/json");
});

app.MapPost("/api/analyze", async (Request input, CancellationToken ct) =>
{
    if (string.IsNullOrWhiteSpace(input.Csv) || input.Csv.Length > 500000 ||
        input.Setting < 0 || input.Setting > 10000)
        return Results.BadRequest(new {error = "Check CSV size and setting range."});
    if (!await workers.WaitAsync(0, ct))
        return Results.Problem("Analysis busy. Retry shortly.", statusCode:429);
    try
    {
        var output = await Analyze(input, ct);
        using var doc = JsonDocument.Parse(output);
        if (doc.RootElement.TryGetProperty("error", out var problem))
            return Results.BadRequest(new {error = problem.GetString()});
        using var db = Open();
        using var insert = db.CreateCommand();
        insert.CommandText = "INSERT INTO reports(setting,result) VALUES($s,$r) RETURNING id";
        insert.Parameters.AddWithValue("$s", input.Setting);
        insert.Parameters.AddWithValue("$r", output);
        var id = (long)insert.ExecuteScalar()!;
        return Results.Created($"/api/reports/{id}", new { id });
    }
    catch (OperationCanceledException) { return Results.StatusCode(504); }
    catch (Exception e)
    {
        app.Logger.LogError(e, "Report generation failed");
        return Results.Problem("Check Python dependencies and server logs.", statusCode:500);
    }
    finally { workers.Release(); }
});

async Task<string> Analyze(Request input, CancellationToken ct)
{
    using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
    timeout.CancelAfter(TimeSpan.FromSeconds(30));
    using var process = new Process {
        StartInfo = new ProcessStartInfo(builder.Configuration["PYTHON"] ?? "python3", "engine.py") {
            RedirectStandardInput=true, RedirectStandardOutput=true, UseShellExecute=false
        }
    };
    process.Start();
    using var registration = timeout.Token.Register(() => {
        if (!process.HasExited) process.Kill(entireProcessTree:true);
    });
    var output = process.StandardOutput.ReadToEndAsync(timeout.Token);
    await process.StandardInput.WriteAsync(JsonSerializer.Serialize(input, JsonSerializerOptions.Web));
    process.StandardInput.Close();
    await process.WaitForExitAsync(timeout.Token);
    if (process.ExitCode != 0) throw new InvalidOperationException("Worker exited unsuccessfully.");
    return await output;
}
app.Run();
record Request(string Csv, double Setting);
