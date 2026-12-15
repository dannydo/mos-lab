#!/bin/sh
# Installed by office-fleet to /usr/local/sbin/office-poweroff-if-idle
#
# Powers the machine off ONLY when nobody is using it.
#   --check     print IDLE or BUSY users=<names>   (never changes anything)
#   --poweroff  re-check right now; power off if IDLE, otherwise do nothing
#
# "Busy" = any logged-in local/graphical session (a locked screen still counts,
# and so does a RustDesk-driven desktop). SSH sessions of the admin account
# itadmin (our own Ansible runs) and the GDM greeter do not count.

busy_users() {
  for s in $(loginctl list-sessions --no-legend 2>/dev/null | awk '{print $1}'); do
    class=$(loginctl show-session "$s" -p Class --value 2>/dev/null)
    [ "$class" = "user" ] || continue
    remote=$(loginctl show-session "$s" -p Remote --value 2>/dev/null)
    name=$(loginctl show-session "$s" -p Name --value 2>/dev/null)
    if [ "$remote" = "no" ] || [ "$name" != "itadmin" ]; then
      echo "$name"
    fi
  done | sort -u | tr '\n' ',' | sed 's/,$//'
}

users=$(busy_users)

case "$1" in
  --check)
    if [ -z "$users" ]; then echo "IDLE"; else echo "BUSY users=$users"; fi
    ;;
  --poweroff)
    if [ -z "$users" ]; then
      logger -t office-fleet "weekly update finished, no active users: powering off"
      systemctl poweroff
    else
      logger -t office-fleet "weekly update finished, users still logged in ($users): NOT powering off"
      echo "BUSY users=$users"
    fi
    ;;
  *)
    echo "usage: $0 --check | --poweroff" >&2
    exit 2
    ;;
esac
