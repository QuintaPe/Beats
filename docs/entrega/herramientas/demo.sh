#!/usr/bin/env bash
# Material de ejemplo para las capturas: 5 beats sintetizados (máster, stems y portada), 2 productos y un voice tag.
# Todo se genera aquí con ffmpeg e ImageMagick (sin descargas). Uso: demo.sh <carpeta>. Si ya existe, no hace nada.
set -euo pipefail
D=${1:?carpeta de salida}
[ -f "$D/listo" ] && exit 0
rm -rf "$D" && mkdir -p "$D" && cd "$D"
FONT_BOLD=$(fc-match -f '%{file}' 'Red Hat Display:black' 2>/dev/null || echo DejaVu-Sans-Bold)
FONT_TEXT=$(fc-match -f '%{file}' 'Red Hat Text:medium' 2>/dev/null || echo DejaVu-Sans)
# slug|bpm|raíz Hz|modo|hats por pulso|patrón|color1|color2|título
while IFS='|' read -r slug bpm root mode hats pat c1 c2 title; do
  [ -z "$slug" ] && continue
  p=$(echo "scale=6; 60/$bpm" | bc)
  if [ "$mode" = minor ]; then third=3; prog="if(eq(B,0),0,if(eq(B,1),8,if(eq(B,2),3,10)))"; else third=4; prog="if(eq(B,0),0,if(eq(B,1),7,if(eq(B,2),9,5)))"; fi
  B="mod(floor(t/(4*$p)),4)"; prog=${prog//B/$B}
  kick="sin(2*PI*(45*mod(t,$p)+110/30*(1-exp(-30*mod(t,$p)))))*exp(-6*mod(t,$p))*0.9"
  if [ "$pat" = dembow ]; then
    sn="(random(0)*2-1)*(exp(-20*mod(t-0.75*$p,2*$p))+exp(-20*mod(t-1.5*$p,2*$p)))*0.35"
  else
    sn="((random(0)*2-1)*0.4+sin(2*PI*190*mod(t-$p,2*$p))*0.3)*exp(-18*mod(t-$p,2*$p))"
  fi
  hh="(random(1)*2-1)*exp(-70*mod(t,$p/$hats))*0.18"
  f="$root*pow(2,($prog)/12)"
  bass="sin(2*PI*$f*t)*0.4*(1-0.6*mod(t,$p)/$p)"
  pad="(sin(2*PI*4*$f*t)+sin(2*PI*4*$f*pow(2,$third/12)*t)+sin(2*PI*4*$f*pow(2,7/12)*t))*0.06*(0.8+0.2*sin(2*PI*t/(2*$p)))"
  mk() { ffmpeg -nostdin -hide_banner -loglevel error -y -f lavfi -i "aevalsrc=exprs='$1':s=44100:d=64" -af "afade=t=in:d=0.5,afade=t=out:st=61:d=3" -c:a pcm_s16le "$2"; }
  mkdir -p "$slug/stems"
  mk "$kick+$sn+$hh" "$slug/stems/drums.wav"
  mk "$bass" "$slug/stems/bass.wav"
  mk "$pad" "$slug/stems/chords.wav"
  ffmpeg -nostdin -hide_banner -loglevel error -y -i "$slug/stems/drums.wav" -i "$slug/stems/bass.wav" -i "$slug/stems/chords.wav" \
    -filter_complex "amix=inputs=3:normalize=0,alimiter=limit=0.9,aformat=channel_layouts=stereo" -c:a pcm_s16le "$slug/master.wav"
  ffmpeg -nostdin -hide_banner -loglevel error -y -i "$slug/master.wav" -c:a libmp3lame -b:a 320k "$slug/master.mp3"
  (cd "$slug/stems" && rm -f ../stems.zip && zip -q ../stems.zip drums.wav bass.wav chords.wav)
  magick -size 1400x1400 -seed ${#title}$bpm plasma:"$c1-$c2" -blur 0x18 \
    \( -size 1400x1400 radial-gradient:"none-#000000b0" \) -compose over -composite \
    -fill '#ffffff22' -draw "circle 700,620 700,260" -fill none -stroke '#ffffffaa' -strokewidth 6 -draw "circle 700,620 700,300" \
    -stroke none -fill white -font "$FONT_BOLD" -pointsize 110 -gravity south -annotate +0+190 "$title" \
    -font "$FONT_TEXT" -pointsize 46 -fill '#ffffffcc' -annotate +0+120 "$bpm BPM · DEMO" \
    -quality 88 "$slug/cover.jpg"
  echo "$slug ok"
done <<'LIST'
neon-drift|140|46.25|minor|4|backbeat|#3a0ca3|#f72585|NEON DRIFT
golden-hour|90|58.27|major|2|backbeat|#f9a03f|#7b2d26|GOLDEN HOUR
lluvia-lenta|82|55.00|minor|2|backbeat|#355070|#6d597a|LLUVIA LENTA
calor|95|49.00|minor|2|dembow|#ff5400|#ffbd00|CALOR
ritual|108|65.41|minor|3|backbeat|#2d6a4f|#d4a373|RITUAL
LIST
# Voice tag de prueba: dos tonos breves (sustituible desde Ajustes)
ffmpeg -nostdin -hide_banner -loglevel error -y -f lavfi -i "aevalsrc=exprs='(sin(2*PI*880*t)*lt(t,0.25)+sin(2*PI*1320*t)*gte(t,0.3)*lt(t,0.6))*0.5*exp(-2*mod(t,0.3))':s=44100:d=0.8" -c:a pcm_s16le voice-tag.wav

# Productos: portada propia y demo a partir del material anterior.
product() { # slug|color1|color2|título|subtítulo|origen del demo
  mkdir -p "$1"
  magick -size 1400x1400 -seed ${#4} plasma:"$2-$3" -blur 0x22 \( -size 1400x1400 radial-gradient:"none-#000000c0" \) -compose over -composite \
    -fill none -stroke '#ffffff88' -strokewidth 5 -draw "roundrectangle 300,250 1100,850 60,60" \
    -stroke none -fill white -font "$FONT_BOLD" -pointsize 104 -gravity south -annotate +0+190 "$4" \
    -font "$FONT_TEXT" -pointsize 46 -fill '#ffffffcc' -annotate +0+120 "$5" -quality 88 "$1/cover.jpg"
  ffmpeg -nostdin -hide_banner -loglevel error -y -i "$6" -t 30 -af "afade=t=out:st=27:d=3" -c:a libmp3lame -b:a 192k "$1/master.mp3"
  (cd "$1" && zip -q pack.zip master.mp3)
}
product drumkit-mpr-vol-1 '#1b1b1b' '#f2a93b' 'DRUMKIT VOL. 1' 'MPR BEATS · DEMO' neon-drift/stems/drums.wav
product plantilla-vocal-rnb '#3c1642' '#f9a03f' 'PLANTILLA VOCAL' 'FL STUDIO · DEMO' golden-hour/master.wav
touch listo
