#!/bin/sh
client=
event=pre
form=json
while [ "$#" -ge 2 ]; do
  case $1 in
    --client) client=$2 ;;
    --event) event=$2 ;;
    --deny-form) form=$2 ;;
  esac
  shift 2
done
case $client in claude|codex|omp) ;; *) exit 70 ;; esac
case $event in pre|post|failure|session) ;; *) exit 70 ;; esac
case $form in json|exit2) ;; *) exit 70 ;; esac
nl='
'
home=
slow='Calmer could not check this call in time: it is too slow to check.'

stamp() {
  [ -n "$home" ] && [ -d "$home/state" ] || return 0
  now=$(date +%s 2>/dev/null) || return 0
  tmp="$home/state/.$1.$$"
  ( set -C; printf '%s\n' "$now" >"$tmp" ) 2>/dev/null || return 0
  mv -f "$tmp" "$home/state/$1" 2>/dev/null || rm -f "$tmp" 2>/dev/null
  return 0
}

broken() {
  stamp "hook-failed.$client"
  exit 70
}

user=$(/usr/bin/id -un 2>/dev/null) || exit 70
case $user in '' | *[!A-Za-z0-9._-]*) exit 70 ;; esac
eval "account=~$user"
case $account in /*) ;; *) exit 70 ;; esac
sentinel="$account/.calmer.configured"
[ -e "$sentinel" ] || [ -L "$sentinel" ] || exit 0

{ IFS= read -r home <"$sentinel"; } 2>/dev/null
case $home in /*) ;; *) home=; broken ;; esac
{ IFS= read -r node <"$home/state/node-path"; } 2>/dev/null
case $node in /*) ;; *) broken ;; esac
[ -f "$node" ] && [ -x "$node" ] || broken

case $0 in */*) here=${0%/*} ;; *) here=. ;; esac
unset NODE_OPTIONS NODE_PATH NODE_EXTRA_CA_CERTS LD_PRELOAD DYLD_INSERT_LIBRARIES

exec 3<&0
out=$(
  "$node" "$here/hook-process.mjs" --client "$client" --event "$event" <&3 2>/dev/null &
  np=$!
  wd=
  if [ "$event" = pre ]; then
    (
      trap 'kill "$sp" 2>/dev/null; exit 0' TERM
      sleep 50 &
      sp=$!
      wait "$sp"
      kill -TERM "$np" 2>/dev/null
    ) >/dev/null 2>&1 </dev/null &
    wd=$!
  fi
  wait "$np" 2>/dev/null
  status=$?
  [ -n "$wd" ] && kill -TERM "$wd" 2>/dev/null
  [ "$event" = pre ] && [ "$status" -eq 143 ] && printf 'SLOW\nEND\n'
  exit 0
)
exec 3<&-

case $out in *"$nl"*) ;; *) broken ;; esac
first=${out%%"$nl"*}
rest=${out#*"$nl"}
rest=${rest%%"$nl"*}
[ "$rest" = END ] || broken

if [ "$event" != pre ]; then
  case $first in '{'*'}') ;; *) broken ;; esac
  [ "$first" = '{}' ] || printf '%s\n' "$first"
  [ "$event" = session ] || stamp "hook-post.$client"
  exit 0
fi

kind=
case $first in
  '{"d":"allow"}') decision=allow ;;
  '{"d":"allow","k":"doctor"}') decision=allow; kind=doctor ;;
  '{"d":"deny","r":"'*'"}') decision=deny; reason=${first#'{"d":"deny","r":"'} ;;
  '{"d":"ask","r":"'*'"}') decision=ask; reason=${first#'{"d":"ask","r":"'} ;;
  SLOW) decision=deny; reason=$slow; stamp "hook-failed.$client" ;;
  *) broken ;;
esac

if [ "$decision" = allow ]; then
  if [ "$kind" = doctor ]; then stamp "hook-doctor.$client"; else stamp "hook-pre.$client"; fi
  exit 0
fi

reason=${reason%'"}'}
if [ "$form" = exit2 ]; then
  printf '%s\n' "calmer: $reason" >&2
  exit 2
fi
printf '%s\n' '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"'"$decision"'","permissionDecisionReason":"'"$reason"'"}}'
exit 0
