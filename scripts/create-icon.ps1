$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$bitmap = New-Object System.Drawing.Bitmap 128, 128
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
$graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$graphics.Clear([System.Drawing.Color]::FromArgb(255, 38, 24, 45))
$heart = New-Object System.Drawing.Drawing2D.GraphicsPath
$heart.AddBezier(64, 106, 52, 94, 18, 70, 18, 45)
$heart.AddBezier(18, 45, 18, 18, 52, 15, 64, 39)
$heart.AddBezier(64, 39, 76, 15, 110, 18, 110, 45)
$heart.AddBezier(110, 45, 110, 70, 76, 94, 64, 106)
$heart.CloseFigure()
$brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush ([System.Drawing.Point]::new(30, 20)), ([System.Drawing.Point]::new(90, 105)), ([System.Drawing.Color]::FromArgb(255, 207, 231)), ([System.Drawing.Color]::FromArgb(245, 88, 160))
$graphics.FillPath($brush, $heart)
$highlight = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(170, 255, 244, 249))
$graphics.FillEllipse($highlight, 30, 32, 10, 17)
$destination = Join-Path $PSScriptRoot '../media'
[System.IO.Directory]::CreateDirectory($destination) | Out-Null
$bitmap.Save((Join-Path $destination 'icon.png'), [System.Drawing.Imaging.ImageFormat]::Png)
$highlight.Dispose(); $brush.Dispose(); $heart.Dispose(); $graphics.Dispose(); $bitmap.Dispose()
