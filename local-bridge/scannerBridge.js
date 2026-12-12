import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const WIA_PNG_FORMAT = '{B96B3CAE-0728-11D3-9D7B-0000F81EF32E}';

function runPowerShell(scriptText, timeoutMs = 60000) {
  return new Promise((resolve, reject) => {
    if (process.platform !== 'win32') {
      reject(new Error('WIA Scanner integration is only supported on Windows.'));
      return;
    }

    const encoded = Buffer.from(scriptText, 'utf16le').toString('base64');
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-STA', '-EncodedCommand', encoded],
      { timeout: timeoutMs, maxBuffer: 10 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          const msg = (stderr || stdout || error.message || '').trim();
          reject(new Error(msg || 'PowerShell WIA command failed'));
          return;
        }
        resolve(stdout.trim());
      }
    );
  });
}

export async function listWiaScanners() {
  if (process.platform !== 'win32') {
    return [];
  }

  const script = `
    $ErrorActionPreference = 'Stop'
    $dm = New-Object -ComObject WIA.DeviceManager
    $list = @()
    foreach ($d in $dm.DeviceInfos) {
      if ($d.Type -eq 1) {
        $name = ''
        try { $name = [string]$d.Properties.Item('Name').Value } catch { $name = [string]$d.DeviceID }
        $list += [PSCustomObject]@{ deviceId = [string]$d.DeviceID; name = $name }
      }
    }
    if ($list.Count -eq 0) {
      Write-Output '[]'
    } else {
      $list | ConvertTo-Json -Compress
    }
  `;

  const raw = await runPowerShell(script, 15000);
  if (!raw) return [];
  const parsed = JSON.parse(raw);
  return Array.isArray(parsed) ? parsed : [parsed];
}

export async function scanWithWia({
  deviceId = '',
  dpi = 200,
  colorMode = 'color',
  useDialog = false,
} = {}) {
  const safeDpi = Math.min(600, Math.max(75, Math.round(Number(dpi) || 200)));
  const intent = colorMode === 'grayscale' ? 2 : 1;
  const outBase = path.join(
    os.tmpdir(),
    `ShopToolsHub-Scan-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
  );
  const escapedDeviceId = String(deviceId || '').replace(/'/g, "''");
  const escapedBase = outBase.replace(/'/g, "''");

  const script = `
    $ErrorActionPreference = 'Stop'
    $targetId = '${escapedDeviceId}'
    $dpi = ${safeDpi}
    $intent = ${intent}
    $useDialog = ${useDialog ? '$true' : '$false'}
    $outBase = '${escapedBase}'

    function TrySetProp($props, $name, $val) {
      try {
        $p = $props.Item($name)
        if ($null -ne $p -and -not $p.IsReadOnly) {
          $p.Value = $val
        }
      } catch {}
    }

    $img = $null
    if ($useDialog) {
      $dlg = New-Object -ComObject WIA.CommonDialog
      $img = $dlg.ShowAcquireImage(1, $intent, 65536, '${WIA_PNG_FORMAT}', $false, $true, $false)
    } else {
      $dm = New-Object -ComObject WIA.DeviceManager
      $selectedInfo = $null
      foreach ($d in $dm.DeviceInfos) {
        if ($d.Type -eq 1) {
          if (-not $targetId -or $d.DeviceID -eq $targetId) {
            $selectedInfo = $d
            break
          }
        }
      }

      if ($null -eq $selectedInfo) {
        throw 'No connected WIA scanner found. Check USB/Wi-Fi scanner connection.'
      }

      $device = $selectedInfo.Connect()
      $item = $device.Items.Item(1)

      TrySetProp $item.Properties 'Current Intent' $intent
      TrySetProp $item.Properties 'Horizontal Resolution' $dpi
      TrySetProp $item.Properties 'Vertical Resolution' $dpi

      try {
        $img = $item.Transfer('${WIA_PNG_FORMAT}')
      } catch {
        $img = $item.Transfer()
      }
    }

    if ($null -eq $img) {
      throw 'Scan cancelled or returned no image.'
    }

    $ext = $img.FileExtension
    if (-not $ext) { $ext = 'png' }
    $finalPath = "$outBase.$ext"
    $img.SaveFile($finalPath)
    Write-Output $finalPath
  `;

  let savedPath = null;
  try {
    savedPath = await runPowerShell(script, 90000);
    if (!savedPath) {
      throw new Error('Scanner did not produce an output file.');
    }

    const buffer = await fs.readFile(savedPath);
    const ext = path.extname(savedPath).toLowerCase().replace('.', '') || 'png';
    const mimeMap = {
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      bmp: 'image/bmp',
      tif: 'image/tiff',
      tiff: 'image/tiff',
    };

    return {
      imageBase64: buffer.toString('base64'),
      mimeType: mimeMap[ext] || 'image/png',
      fileName: `scan-${Date.now()}.${ext}`,
    };
  } finally {
    if (savedPath) {
      await fs.unlink(savedPath).catch(() => {});
    }
  }
}
