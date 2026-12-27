# Joins frames and music. Usage: sh join.sh FRAMES MUSIC.wav OUT.mp4
ffmpeg -v error -y -framerate 30 -i "$1/%05d.jpg" -i "$2" -af "loudnorm=I=-14:TP=-1.2:LRA=14,aresample=48000" -c:v libx264 -preset medium -crf 22 -maxrate 12M -bufsize 24M \
  -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:a aac -b:a 256k -movflags +faststart -t 58 "$3"
