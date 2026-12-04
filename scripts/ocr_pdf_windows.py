"""OCR PDF hasil scan memakai Windows.Media.Ocr bawaan Windows.

Contoh:
    python scripts/ocr_pdf_windows.py data/materials_raw/Informatika_BS_KLS_XII.pdf

Hasil: data/materials_extracted/<nama>_ocr.txt dengan penanda halaman.
Tidak butuh Tesseract; hanya Windows 10/11 dengan bahasa OCR terpasang.
"""

import subprocess
import sys
import tempfile
from pathlib import Path

import pymupdf

OUT_DIR = Path("data/materials_extracted")
DPI = 200

PS_SCRIPT = r"""
param([string]$Dir)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]
function Await($WinRtTask, $ResultType) {
    $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
    $netTask = $asTask.Invoke($null, @($WinRtTask))
    $netTask.Wait(-1) | Out-Null
    $netTask.Result
}
[Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime] > $null
[Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType = WindowsRuntime] > $null
[Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime] > $null
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
foreach ($png in (Get-ChildItem -Path $Dir -Filter *.png | Sort-Object Name)) {
    $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($png.FullName)) ([Windows.Storage.StorageFile])
    $stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
    $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bitmap = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $result = Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
    [IO.File]::WriteAllText([IO.Path]::ChangeExtension($png.FullName, '.txt'), $result.Text, [Text.Encoding]::UTF8)
    $stream.Dispose()
}
"""


def ocr(pdf_path: Path) -> Path:
    doc = pymupdf.open(pdf_path)
    page_count = doc.page_count
    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        for i, page in enumerate(doc, start=1):
            page.get_pixmap(dpi=DPI).save(tmp_dir / f"page_{i:04d}.png")
        doc.close()

        ps1 = tmp_dir / "ocr.ps1"
        ps1.write_text(PS_SCRIPT, encoding="utf-8")
        subprocess.run(
            ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", ps1, "-Dir", tmp_dir],
            check=True,
        )

        parts = []
        for i in range(1, page_count + 1):
            txt = tmp_dir / f"page_{i:04d}.txt"
            parts.append(f"\n===== HALAMAN {i} =====\n{txt.read_text(encoding='utf-8') if txt.exists() else ''}")

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    out_path = OUT_DIR / f"{pdf_path.stem}_ocr.txt"
    out_path.write_text("".join(parts), encoding="utf-8")
    return out_path


def main(args: list[str]) -> int:
    if not args:
        print("Pakai: python scripts/ocr_pdf_windows.py <file.pdf>")
        return 1
    for arg in args:
        out = ocr(Path(arg))
        print(f"{arg} -> {out} ({out.stat().st_size} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
