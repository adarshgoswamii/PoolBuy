<?php
// Sprite coordinates are specific to the supplied 1254px catalog sheet.
// GENERATED — REPRESENTATIVE. Never overwrite an existing catalog photograph.
if (PHP_SAPI !== 'cli' || !defined('POOLBUY_DEMO_SEED')) exit(1);
$sheet = imagecreatefrompng(__DIR__ . '/seed-data/representative.png');
$ids = [28,29,31,32,33,34,35,36,40,41,42,43,44,45,115,52,53,54,2001,2002,2003,2004,2006,2007,2011];
$dir = $upload . '/image/catalog/illustrations';
if (!is_dir($dir) && !mkdir($dir, 0755, true)) throw new RuntimeException('Cannot create catalog image directory.');
$ys = [0,263,506,766,1009,1254];
$xs = [0,246,497,756,992,1254];
foreach ($ids as $i=>$id) {
    $col = $i % 5;
    $row = intdiv($i, 5);
    $x = $xs[$col];
    $y = $ys[$row];
    $w = $xs[$col+1]-$x;
    $h = $ys[$row+1]-$y;
    $file = "$dir/$id.jpg";
    if (!is_file($file)) {
        $tile = imagecreatetruecolor(286,286);
        imagefill($tile,0,0,imagecolorallocate($tile,255,255,255));
        imagecopy($tile,$sheet,intdiv(286-$w,2),intdiv(286-$h,2),$x,$y,$w,$h);
        if (!imagejpeg($tile,$file,95)) throw new RuntimeException("Cannot save illustration for $id.");
    }
    $catalog['products'][$id]['image'] = "catalog/illustrations/$id.jpg";
}
unset($tile,$sheet);
