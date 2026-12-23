#!/usr/bin/env bash
# Starts OBS with an isolated config, so the user's own OBS settings are never touched.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; cfg="$here/.obs-config"; o="$cfg/obs-studio"; raw="$(cd "$here/../../source-footage/raw" && pwd)"
umask 077
mkdir -p "$o/basic/profiles/Trailer" "$o/basic/scenes" "$o/plugin_config/obs-websocket"
if [ ! -f "$o/plugin_config/obs-websocket/config.json" ]; then
  pw="$(head -c 18 /dev/urandom | base64 | tr -d '/+=')"
  printf '{"alerts_enabled":false,"auth_required":true,"first_load":false,"server_enabled":true,"server_password":"%s","server_port":4455}\n' "$pw" > "$o/plugin_config/obs-websocket/config.json"
fi
cat > "$o/global.ini" <<I
[General]
FirstRun=true
LastVersion=503447555
EnableAutoUpdates=false
[Basic]
Profile=Trailer
ProfileDir=Trailer
SceneCollection=Trailer
SceneCollectionFile=Trailer
ConfigOnNewProfile=false
[BasicWindow]
SysTrayEnabled=false
I
cat > "$o/basic/profiles/Trailer/basic.ini" <<I
[General]
Name=Trailer
[Video]
BaseCX=1920
BaseCY=1080
OutputCX=1920
OutputCY=1080
FPSType=0
FPSCommon=60
ColorFormat=NV12
ColorSpace=709
ColorRange=Partial
[Output]
Mode=Advanced
[AdvOut]
RecType=Standard
RecFilePath=$raw
RecFormat2=mkv
RecEncoder=${OBS_ENCODER:-ffmpeg_nvenc}
RecTracks=1
RecAudioEncoder=ffmpeg_aac
Track1Bitrate=320
[Audio]
SampleRate=48000
ChannelSetup=Stereo
I
echo '{"rate_control":"CQP","cqp":14,"preset2":"p5","tune":"hq","multipass":"disabled","profile":"high","bf":2}' > "$o/basic/profiles/Trailer/recordEncoder.json"
export XDG_CONFIG_HOME="$cfg"
exec obs --multi --minimize-to-tray --disable-shutdown-check --disable-updater --profile Trailer
