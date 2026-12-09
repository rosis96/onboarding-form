<?php

namespace Tests\Feature;

use App\Models\CalendarConnection;
use App\Models\ExportFile;
use App\Support\CsvSafety;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class ExportAndFileTest extends TestCase
{
    public function test_formula_like_cells_are_neutralized(): void
    {
        $this->assertSame("'=HYPERLINK(\"x\")", CsvSafety::cell('=HYPERLINK("x")'));
        $this->assertSame("'@SUM(A1)", CsvSafety::cell('@SUM(A1)'));
        $this->assertSame('-42', CsvSafety::cell('-42'));
        $this->assertSame('plain', CsvSafety::cell('plain'));
    }

    public function test_json_export_never_contains_integration_credentials(): void
    {
        $client = $this->makeClient()['client'];
        $connection = new CalendarConnection(['display_name' => 'Main calendar']);
        $connection->client_id = $client->id;
        $connection->provider = 'calendly';
        $connection->credentials = ['type' => 'personal_token', 'access_token' => 'super-secret-access-token-value'];
        $connection->save();

        $this->actingAs($this->admin());
        $export = $this->postJson("/api/v1/clients/{$client->id}/exports", ['format' => 'json', 'categories' => ['company', 'calendars']])
            ->assertCreated()
            ->assertJsonPath('data.status', 'completed');

        $file = ExportFile::findOrFail($export->json('data.files.0.id'));
        $contents = Storage::disk($file->disk)->get($file->path);
        $this->assertStringContainsString('Acme Test Co', $contents);
        $this->assertStringNotContainsString('super-secret-access-token-value', $contents);
        $this->assertStringNotContainsString('access_token', $contents);
    }

    public function test_exports_require_permission(): void
    {
        $client = $this->makeClient()['client'];
        $reader = $this->admin('read_only');
        $client->assignments()->create(['user_id' => $reader->id, 'role' => 'viewer']);

        $this->actingAs($reader)->postJson("/api/v1/clients/{$client->id}/exports", ['format' => 'csv', 'categories' => ['company']])->assertForbidden();
    }

    public function test_every_export_format_renders(): void
    {
        $client = $this->makeClient()['client'];
        $this->actingAs($this->admin());

        foreach (['csv', 'xlsx', 'json', 'pdf', 'md', 'txt', 'zip'] as $format) {
            $this->postJson("/api/v1/clients/{$client->id}/exports", ['format' => $format, 'department' => 'copywriting'])
                ->assertCreated()
                ->assertJsonPath('data.status', 'completed');
        }
    }

    public function test_disallowed_file_types_are_rejected_and_downloads_need_a_signed_url(): void
    {
        $client = $this->makeClient()['client'];
        $this->actingAs($this->admin());

        $this->post("/api/v1/clients/{$client->id}/files", ['files' => [UploadedFile::fake()->createWithContent('run.php', '<?php echo 1;')]])->assertStatus(422);

        $stored = $this->post("/api/v1/clients/{$client->id}/files", ['files' => [UploadedFile::fake()->createWithContent('notes.txt', 'hello world')]])->assertCreated();
        $fileId = $stored->json('data.0.id');

        $this->get("/api/v1/files/{$fileId}/signed")->assertForbidden();
        $url = $this->getJson("/api/v1/clients/{$client->id}/files/{$fileId}/url")->assertOk()->json('data.url');
        $this->get($url)->assertOk();
    }
}
