<?php

namespace App\Services\Files;

use RuntimeException;

/**
 * Streams file contents to a clamd daemon using the INSTREAM protocol.
 */
class ClamAvScanner implements MalwareScanner
{
    public function __construct(private readonly string $host, private readonly int $port, private readonly int $timeout = 30) {}

    public function scan(string $absolutePath): array
    {
        $socket = @fsockopen($this->host, $this->port, $errno, $errstr, $this->timeout);
        if (! $socket) {
            throw new RuntimeException("Unable to reach the malware scanner: {$errstr}");
        }

        stream_set_timeout($socket, $this->timeout);
        fwrite($socket, "zINSTREAM\0");
        $handle = fopen($absolutePath, 'rb');
        while ($handle && ! feof($handle)) {
            $chunk = (string) fread($handle, 8192);
            fwrite($socket, pack('N', strlen($chunk)).$chunk);
        }
        if ($handle) {
            fclose($handle);
        }
        fwrite($socket, pack('N', 0));
        $response = trim((string) fgets($socket));
        fclose($socket);

        if (str_ends_with($response, 'OK')) {
            return [true, 'Clean'];
        }
        if (str_contains($response, 'FOUND')) {
            return [false, $response];
        }

        throw new RuntimeException('Unexpected scanner response.');
    }
}
