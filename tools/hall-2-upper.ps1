param(
  # 큰 방 윗부분 그림(159:77)의 원본 PNG. 3056x1887px이고 1px이 피그마 1px이다. 저장소 밖에 둔다.
  [Parameter(Mandatory = $true)][string]$Src,
  [string]$Hall2 = (Join-Path $PSScriptRoot '..\src\assets\backdrops\gi-hall-2.jpg'),
  [string]$Out = (Join-Path $PSScriptRoot '..\src\assets\backdrops\gi-hall-2-upper.jpg')
)
# 큰 방 윗부분 그림(gi-hall-2-upper.jpg)을 원본에서 다시 만든다(PLAN 9.1의 큰 방, known-issues 68번과 70번).
#   pwsh -NoProfile -File tools/hall-2-upper.ps1 -Src <원본 PNG>
# 하는 일은 셋이다. 원본의 오른쪽 아래에 복도 그림(gi-hall-2) 오른쪽 끝의 기둥, 청록 띠, 벽을 위로 이어 그리고,
# 위쪽 97px을 잘라 내고, 1/1.5로 줄여 JPEG(품질 85)로 저장한다. 끝에 이음매의 색 차이를 재어 한 줄로 적는다.
# 기둥, 청록 띠, 벽은 복도 그림의 위쪽 40행에서 열마다 색을 읽어 위로 뽑아 올린다. 가로대, 홈, 윗단의 치수는 디자인 담당의 도형(159:79~159:83)을 따른다.
# 좌표는 옮긴 뒤의 피그마 px이다. 원본의 행 r은 y = r - 2155, 열 c는 x = c + 1426이다.
# Windows의 System.Drawing을 쓴다. PowerShell의 변수 이름은 대소문자를 가리지 않으므로 이름을 겹치게 짓지 않는다(known-issues 71번).
Add-Type -AssemblyName System.Drawing
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$UL = 1426; $UT = -2155; $SEAM = -268   # 윗부분 그림의 왼쪽 끝, 원본의 위 끝, 두 그림이 만나는 선(복도 그림의 위 끝)
$H2L = 1242; $H2SPAN = 2896             # 복도 그림의 왼쪽 끝과 가로 길이
$PIPE_L = 3704; $PIPE_R = 3772          # 복도의 검은 기둥(그림 파일의 열 1642~1685)
$TEAL_L = 3818; $LINTEL_R = 3855        # 청록 띠의 왼쪽 끝, 가로대의 오른쪽 끝
$BAND_L = 3866; $WALL_R = 4138          # 벽 윗단의 왼쪽 끝, 복도 그림의 오른쪽 끝(열 1718~1930)
$TOP = -451; $LINTEL_B = -416; $BLOCK_T = -425; $BAND_B = -396
$BLEND = 36                             # 이음매에서 이만큼 위까지는 복도 맨 윗줄의 색에서 그 열의 대표 색으로 옮겨 간다
$BAND_RGB = 0, 4, 9                     # 디자인 담당의 윗단 색(#000409)
$CROP_TOP = 97; $SHRINK = 1.5; $JPEG_Q = 85
$fmt = [System.Drawing.Imaging.PixelFormat]::Format24bppRgb

# 복도 그림의 위쪽 40행을 읽는다
$ROWS = 40
$hallBmp = New-Object System.Drawing.Bitmap((Resolve-Path $Hall2).Path)
$hallCols = $hallBmp.Width
$lock = $hallBmp.LockBits((New-Object System.Drawing.Rectangle(0, 0, $hallCols, $ROWS)), [System.Drawing.Imaging.ImageLockMode]::ReadOnly, $fmt)
$hb = New-Object byte[] ($lock.Stride * $ROWS)
[System.Runtime.InteropServices.Marshal]::Copy($lock.Scan0, $hb, 0, $hb.Length)
$hs = $lock.Stride
$hallBmp.UnlockBits($lock); $hallBmp.Dispose()

$stat = @{}
function Stat([int]$c) {
  # 맨 윗줄 색(행 0~2의 평균)과 대표 색(40행의 채널별 중앙값). R, G, B 순서로 여섯 값.
  if ($stat.ContainsKey($c)) { return , $stat[$c] }
  $o = New-Object double[] 6
  for ($k = 0; $k -lt 3; $k++) {
    $vals = New-Object double[] $ROWS
    for ($y = 0; $y -lt $ROWS; $y++) { $vals[$y] = $hb[$y * $hs + $c * 3 + (2 - $k)] }
    $o[$k] = ($vals[0] + $vals[1] + $vals[2]) / 3
    $sorted = [double[]]($vals | Sort-Object)
    $o[3 + $k] = ($sorted[$ROWS / 2 - 1] + $sorted[$ROWS / 2]) / 2
  }
  $stat[$c] = $o
  return , $o
}
function Sample([double]$x, [int]$lo, [int]$hi) {
  # 피그마 x의 픽셀 가운데에 해당하는 복도 그림의 열을 두 열 사이에서 보간해 읽는다. 구조물 안쪽 열 [lo, hi]를 벗어나지 않는다.
  $u = ($x + 0.5 - $H2L) * $hallCols / $H2SPAN - 0.5
  if ($u -lt $lo) { $u = $lo }
  if ($u -gt $hi) { $u = $hi }
  $c0 = [int][math]::Floor($u); $c1 = [math]::Min($c0 + 1, $hi); $f = $u - $c0
  $sa = Stat $c0; $sb = Stat $c1
  $o = New-Object double[] 6
  for ($i = 0; $i -lt 6; $i++) { $o[$i] = $sa[$i] * (1 - $f) + $sb[$i] * $f }
  return , $o
}

# 원본을 24bpp로 옮기고, 고칠 행(구조물의 위 끝부터 그림의 아래 끝까지)을 바이트로 꺼낸다
$image = [System.Drawing.Bitmap]::FromFile((Resolve-Path $Src).Path)
$srcW = $image.Width; $srcH = $image.Height
$full = New-Object System.Drawing.Bitmap($srcW, $srcH, $fmt)
$gfx = [System.Drawing.Graphics]::FromImage($full)
$gfx.DrawImage($image, 0, 0, $srcW, $srcH)
$gfx.Dispose(); $image.Dispose()
if ($SEAM - $UT -ne $srcH) { throw "이음매의 행 $($SEAM - $UT)이 원본의 높이 $srcH 와 다르다" }
$r0 = $TOP - $UT; $nrows = $srcH - $r0
$lock = $full.LockBits((New-Object System.Drawing.Rectangle(0, $r0, $srcW, $nrows)), [System.Drawing.Imaging.ImageLockMode]::ReadWrite, $fmt)
$cb = New-Object byte[] ($lock.Stride * $nrows)
[System.Runtime.InteropServices.Marshal]::Copy($lock.Scan0, $cb, 0, $cb.Length)
$cs = $lock.Stride

$wts = New-Object double[] $nrows
for ($i = 0; $i -lt $nrows; $i++) {
  $t = [math]::Min(1.0, [math]::Max(0.0, ($SEAM - ($r0 + $i + $UT + 0.5)) / $BLEND))
  $wts[$i] = $t * $t * (3 - 2 * $t)
}
function Extrude([int]$x, [double[]]$s, [int]$i0) {
  $col = $x - $UL
  for ($i = $i0; $i -lt $nrows; $i++) {
    $wt = $wts[$i]; $o = $i * $cs + $col * 3
    $cb[$o + 2] = [byte][math]::Round($s[0] * (1 - $wt) + $s[3] * $wt)
    $cb[$o + 1] = [byte][math]::Round($s[1] * (1 - $wt) + $s[4] * $wt)
    $cb[$o] = [byte][math]::Round($s[2] * (1 - $wt) + $s[5] * $wt)
  }
}
function Fill([int]$x0, [int]$x1, [int]$i0, [int]$i1, [double[]]$rgb) {
  $rr = [byte][math]::Round($rgb[0]); $gg = [byte][math]::Round($rgb[1]); $bb = [byte][math]::Round($rgb[2])
  for ($i = $i0; $i -lt $i1; $i++) {
    for ($x = $x0; $x -lt $x1; $x++) { $o = $i * $cs + ($x - $UL) * 3; $cb[$o + 2] = $rr; $cb[$o + 1] = $gg; $cb[$o] = $bb }
  }
}

# 1) 검은 기둥: 복도의 기둥을 구조물의 위 끝까지 올린다
$sum = 0.0, 0.0, 0.0
for ($x = $PIPE_L; $x -lt $PIPE_R; $x++) {
  $s = Sample $x 1642 1685
  Extrude $x $s 0
  for ($k = 0; $k -lt 3; $k++) { $sum[$k] += $s[3 + $k] }
}
$n = $PIPE_R - $PIPE_L
$pipeRgb = [double[]]@(($sum[0] / $n), ($sum[1] / $n), ($sum[2] / $n))
# 2) 가로대: 기둥의 오른쪽에서 청록 띠의 오른쪽 끝까지, 기둥의 평균 색
Fill $PIPE_R $LINTEL_R 0 ($LINTEL_B - $TOP) $pipeRgb
# 3) 청록 띠와 벽: 복도의 열을 그대로 올린다. 가로대 밑, 벽의 위 끝, 윗단 밑에서 시작한다
for ($x = $TEAL_L; $x -lt $WALL_R; $x++) {
  $s = Sample $x 1718 1930
  $i0 = if ($x -lt $LINTEL_R) { $LINTEL_B - $TOP } elseif ($x -lt $BAND_L) { $BLOCK_T - $TOP } else { $BAND_B - $TOP }
  Extrude $x $s $i0
}
# 4) 벽의 어두운 윗단. 가로대와의 사이(3855~3866)는 홈으로 비운다
Fill $BAND_L $WALL_R 0 ($BAND_B - $TOP) ([double[]]$BAND_RGB)

[System.Runtime.InteropServices.Marshal]::Copy($cb, 0, $lock.Scan0, $cb.Length)
$full.UnlockBits($lock)

# 위쪽을 잘라 내고 줄여서 저장한다
$keepH = $srcH - $CROP_TOP
$outW = [int][math]::Round($srcW / $SHRINK); $outH = [int][math]::Round($keepH / $SHRINK)
$small = New-Object System.Drawing.Bitmap($outW, $outH, $fmt)
$gfx = [System.Drawing.Graphics]::FromImage($small)
$gfx.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$gfx.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
$attr = New-Object System.Drawing.Imaging.ImageAttributes
$attr.SetWrapMode([System.Drawing.Drawing2D.WrapMode]::TileFlipXY)
$dest = New-Object System.Drawing.Rectangle(0, 0, $outW, $outH)
$gfx.DrawImage($full, $dest, 0, $CROP_TOP, $srcW, $keepH, [System.Drawing.GraphicsUnit]::Pixel, $attr)
$gfx.Dispose(); $full.Dispose()
$codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
$ep = New-Object System.Drawing.Imaging.EncoderParameters(1)
$ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]$JPEG_Q)
$outPath = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Out)
$small.Save($outPath, $codec, $ep)
$small.Dispose()
"{0}x{1}, {2} bytes -> {3}" -f $outW, $outH, (Get-Item $outPath).Length, $outPath

# 이음매 확인: 저장한 그림의 맨 아랫줄과 복도 그림의 맨 윗줄을 구조물 안의 같은 x에서 비교한다
$upperBmp = New-Object System.Drawing.Bitmap($outPath); $hallBmp = New-Object System.Drawing.Bitmap((Resolve-Path $Hall2).Path)
function At($bmp, [double]$col, [int]$row) {
  $cc = [math]::Min($bmp.Width - 1, [math]::Max(0, $col)); $c0 = [int][math]::Floor($cc); $c1 = [math]::Min($c0 + 1, $bmp.Width - 1); $f = $cc - $c0
  $p0 = $bmp.GetPixel($c0, $row); $p1 = $bmp.GetPixel($c1, $row)
  return , @(($p0.R * (1 - $f) + $p1.R * $f), ($p0.G * (1 - $f) + $p1.G * $f), ($p0.B * (1 - $f) + $p1.B * $f))
}
$worst = 0.0; $worstX = 0; $sumd = 0.0; $count = 0
for ($x = $PIPE_L + 2; $x -lt $WALL_R - 2; $x += 2) {
  if ($x -ge $PIPE_R - 2 -and $x -lt $TEAL_L + 2) { continue }
  $ua = At $upperBmp (($x + 0.5 - $UL) * $upperBmp.Width / $srcW - 0.5) ($upperBmp.Height - 1)
  $ha = At $hallBmp (($x + 0.5 - $H2L) * $hallBmp.Width / $H2SPAN - 0.5) 0
  $dd = [math]::Max([math]::Max([math]::Abs($ua[0] - $ha[0]), [math]::Abs($ua[1] - $ha[1])), [math]::Abs($ua[2] - $ha[2]))
  $sumd += $dd; $count++
  if ($dd -gt $worst) { $worst = $dd; $worstX = $x }
}
$upperBmp.Dispose(); $hallBmp.Dispose()
"이음매 색 차이(구조물 안 {0}곳): 평균 {1:N2}, 최대 {2:N1} (x={3})" -f $count, ($sumd / $count), $worst, $worstX
if ($worst -gt 12) { Write-Error "이음매의 색 차이가 12를 넘는다. 복도 그림의 열 범위(1642~1685, 1718~1930)를 다시 잰다."; exit 1 }
