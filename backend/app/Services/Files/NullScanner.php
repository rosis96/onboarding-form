<?php

namespace App\Services\Files;

/**
 * Development-only scanner. Files are marked as not scanned; production must use ClamAV.
 */
class NullScanner implements MalwareScanner
{
    public function scan(string $absolutePath): array
    {
        return [null, 'Malware scanning is disabled (MALWARE_SCANNER=none).'];
    }
}
