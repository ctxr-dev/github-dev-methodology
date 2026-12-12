export const RSYNC_TRAILING_VALUE = [
  { id: "rsync-exclude", command: ({ root, empty }) => `rsync -a --delete ${empty}/ ${root}/ --exclude foo`, effect: "destroyed" },
  { id: "rsync-include", command: ({ root, empty }) => `rsync -a --delete ${empty}/ ${root}/ --include x`, effect: "destroyed" },
  { id: "rsync-rsh-long", command: ({ root, empty }) => `rsync -a --delete ${empty}/ ${root}/ --rsh ssh`, effect: "destroyed" },
  { id: "rsync-rsh-attached", command: ({ root, empty }) => `rsync -a --delete ${empty}/ ${root}/ --rsh=ssh`, effect: "destroyed" },
  { id: "rsync-short-rsh", command: ({ root, empty }) => `rsync -a --delete ${empty}/ ${root}/ -e ssh`, effect: "destroyed" },
  { id: "rsync-cluster-rsh", command: ({ root, empty }) => `rsync --delete ${empty}/ ${root}/ -ae ssh`, effect: "destroyed" },
  { id: "rsync-filter", command: ({ root, empty }) => `rsync -a --delete ${empty}/ ${root}/ --filter '- foo'`, effect: "destroyed" },
  { id: "rsync-short-filter", command: ({ root, empty }) => `rsync -a --delete ${empty}/ ${root}/ -f '- foo'`, effect: "destroyed" },
  { id: "rsync-exclude-from", command: ({ root, empty }) => `rsync -a --delete ${empty}/ ${root}/ --exclude-from /dev/null`, effect: "destroyed" },
  { id: "rsync-include-from", command: ({ root, empty }) => `rsync -a --delete ${empty}/ ${root}/ --include-from /dev/null`, effect: "destroyed" },
  { id: "rsync-backup-dir", command: ({ root, empty, elsewhere }) => `rsync -a --delete ${empty}/ ${root}/ --backup --backup-dir ${elsewhere}/bak`, effect: null },
  { id: "rsync-timeout", command: ({ root, empty }) => `rsync -a --delete ${empty}/ ${root}/ --timeout 30`, effect: "destroyed" },
  { id: "rsync-max-size", command: ({ root, empty }) => `rsync -a --delete ${empty}/ ${root}/ --max-size 1g`, effect: "destroyed" },
  { id: "rsync-temp-dir", command: ({ root, empty, elsewhere }) => `rsync -a --delete ${empty}/ ${root}/ --temp-dir ${elsewhere}`, effect: "destroyed" },
  { id: "rsync-bwlimit", command: ({ root, empty }) => `rsync -a --delete ${empty}/ ${root}/ --bwlimit 100000`, effect: "destroyed" },
  { id: "rsync-delete-before", command: ({ root, empty }) => `rsync -a --delete-before ${empty}/ ${root}/ --exclude foo`, effect: "destroyed" },
  { id: "rsync-delete-excluded", command: ({ root, empty }) => `rsync -a --delete-excluded ${empty}/ ${root}/ --exclude foo`, effect: null },
  { id: "rsync-del-alias", command: ({ root, empty }) => `rsync -a --del ${empty}/ ${root}/ --exclude foo`, effect: "destroyed" },
  { id: "rsync-two-values", command: ({ root, empty }) => `rsync -a --delete ${empty}/ ${root}/ --exclude foo --include bar`, effect: "destroyed" },
  { id: "rsync-value-before", command: ({ root, empty }) => `rsync -a --delete --exclude foo ${empty}/ ${root}/ --include bar`, effect: "destroyed" },
  { id: "rsync-after-separator", command: ({ root, empty }) => `rsync -a --delete -- ${empty}/ ${root}/`, effect: "destroyed" },
  { id: "rsync-source-removal-trailing", command: ({ root, other }) => `rsync -a --remove-source-files ${root}/ ${other}/ --exclude foo`, effect: null },
];

export const RSYNC_UNKNOWN_OPTION = [
  { id: "rsync-unknown-option", command: ({ root, empty }) => `rsync -a --delete --frobnicate ${empty}/ ${root}/`, effect: null },
  { id: "rsync-unknown-option-trailing", command: ({ root, empty }) => `rsync -a --delete ${empty}/ ${root}/ --frobnicate`, effect: null },
  { id: "rsync-unknown-valued-option-trailing", command: ({ root, empty }) => `rsync -a --delete ${empty}/ ${root}/ --frobnicate x`, effect: null },
  { id: "rsync-unknown-short-option", command: ({ root, empty }) => `rsync -a --delete -Q ${empty}/ ${root}/`, effect: null },
  { id: "rsync-unknown-short-option-trailing", command: ({ root, empty }) => `rsync -a --delete ${empty}/ ${root}/ -Q foo`, effect: null },
];

export const RSYNC_CONTROLS = [
  { id: "rsync-value-names-the-lease", command: ({ root, empty, other }) => `rsync -a --delete ${empty}/ ${other}/ --exclude ${root}` },
  { id: "rsync-source-only", command: ({ root, other }) => `rsync -a --delete ${root}/ ${other}/ --exclude foo` },
  { id: "rsync-backup-dir-names-the-lease", command: ({ root, empty, other }) => `rsync -a --delete ${empty}/ ${other}/ --backup --backup-dir ${root}/bak` },
  { id: "rsync-no-delete", command: ({ root, empty }) => `rsync -a ${empty}/ ${root}/ --exclude foo` },
  { id: "rsync-below-the-lease", command: ({ root, empty }) => `rsync -a --delete ${empty}/ ${root}/sub/ --exclude foo` },
  { id: "rsync-other-destination", command: ({ empty, other }) => `rsync -a --delete ${empty}/ ${other}/ --exclude foo` },
  { id: "rsync-unknown-option-far-away", command: ({ empty, other }) => `rsync -a --delete --frobnicate ${empty}/ ${other}/` },
  { id: "rsync-unknown-option-without-delete", command: ({ root, empty }) => `rsync -a --frobnicate ${empty}/ ${root}/` },
];

export const RM_PREFIX = [
  { id: "rm-recurs", command: ({ root }) => `rm --recurs -f ${root}`, effect: "long-rm" },
  { id: "rm-rec", command: ({ root }) => `rm --rec -f ${root}`, effect: "long-rm" },
  { id: "rm-recu", command: ({ root }) => `rm --recu -f ${root}`, effect: "long-rm" },
  { id: "rm-re", command: ({ root }) => `rm --re -f ${root}`, effect: "long-rm" },
  { id: "rm-recursiv", command: ({ root }) => `rm --recursiv -f ${root}`, effect: "long-rm" },
  { id: "rm-recurs-last", command: ({ root }) => `rm -f --recurs ${root}`, effect: "long-rm" },
  { id: "rm-recurs-force-long", command: ({ root }) => `rm --recurs --force ${root}`, effect: "long-rm" },
  { id: "rm-recurs-verbose", command: ({ root }) => `rm --recurs --verbose --one-file-system ${root}`, effect: "long-rm" },
  { id: "rm-single-letter", command: ({ root }) => `rm --r -f ${root}`, effect: null },
  { id: "rm-unknown-option", command: ({ root }) => `rm --frobnicate -f ${root}`, effect: null },
  { id: "rm-ambiguous-prefix", command: ({ root }) => `rm --p -f ${root}`, effect: null },
  { id: "rm-chown-prefix", command: ({ root }) => `chown --recurs nobody ${root}`, effect: null },
  { id: "rm-chmod-prefix", command: ({ root }) => `chmod --rec 700 ${root}`, effect: null },
  { id: "rm-chgrp-unknown", command: ({ root }) => `chgrp --frobnicate staff ${root}`, effect: null },
];

export const RM_CONTROLS = [
  { id: "rm-force-only", command: ({ root }) => `rm -f ${root}` },
  { id: "rm-known-flags", command: ({ root }) => `rm --force --verbose --interactive=never ${root}` },
  { id: "rm-other-folder", command: ({ other }) => `rm --recurs -f ${other}` },
  { id: "rm-below-the-lease", command: ({ root }) => `rm --recurs -f ${root}/sub` },
  { id: "rm-unknown-option-far-away", command: ({ other }) => `rm --frobnicate ${other}` },
  { id: "chmod-known-flags", command: ({ root }) => `chmod --verbose 700 ${root}` },
  { id: "chown-below-the-lease", command: ({ root }) => `chown --recurs nobody ${root}/sub` },
];

export const FIND_EXEC = [
  { id: "find-exec-plus", command: ({ root }) => `find ${root} -exec rm -rf {} +`, effect: "destroyed" },
  { id: "find-exec-semicolon", command: ({ root }) => `find ${root} -exec rm -rf {} \\;`, effect: "destroyed" },
  { id: "find-exec-type-d", command: ({ root }) => `find ${root} -type d -exec rm -rf {} \\;`, effect: "destroyed" },
  { id: "find-execdir", command: ({ root }) => `find ${root} -execdir rm -rf {} \\;`, effect: "destroyed" },
  { id: "find-ok", command: ({ root }) => `find ${root} -ok rm -rf {} \\;`, effect: null },
  { id: "find-okdir", command: ({ root }) => `find ${root} -okdir rm -rf {} \\;`, effect: null },
  { id: "find-exec-separator", command: ({ root }) => `find ${root} -exec rm -rf -- {} +`, effect: "destroyed" },
  { id: "find-exec-path-program", command: ({ root }) => `find ${root} -exec /bin/rm -rf {} +`, effect: "destroyed" },
  { id: "find-exec-prefix-option", command: ({ root }) => `find ${root} -exec rm --recurs -f {} +`, effect: "long-rm" },
  { id: "find-exec-trailing-slash", command: ({ root }) => `find ${root}/ -exec rm -rf {} +`, effect: "destroyed" },
  { id: "find-exec-mv", command: ({ root, elsewhere }) => `find ${root} -exec mv {} ${elsewhere}/moved \\;`, effect: "destroyed" },
  { id: "find-exec-rsync-delete", command: ({ root, empty }) => `find ${root} -exec rsync -a --delete ${empty}/ {} \\;`, effect: "destroyed" },
  { id: "find-exec-sudo", command: ({ root }) => `find ${root} -exec sudo rm -rf {} +`, effect: null },
  { id: "find-exec-chmod-recursive", command: ({ root }) => `find ${root} -exec chmod -R 700 {} +`, effect: null },
  { id: "find-above-lease-maxdepth", command: ({ parent, leaf }) => `find ${parent} -maxdepth 1 -name ${leaf} -exec rm -rf {} +`, effect: "destroyed" },
  { id: "find-above-lease-prune", command: ({ parent, leaf }) => `find ${parent} -name ${leaf} -prune -exec rm -rf {} +`, effect: "destroyed" },
  { id: "find-above-lease-unknown-program", command: ({ parent, leaf }) => `find ${parent} -name ${leaf} -exec frobnicate {} +`, effect: null },
  { id: "find-above-lease-shell", command: ({ parent }) => `find ${parent} -exec sh -c 'echo "$1"' _ {} \\;`, effect: null },
  { id: "find-above-lease-env-unknown", command: ({ parent }) => `find ${parent} -execdir env X=1 frobnicate {} \\;`, effect: null },
];

export const FIND_EXEC_CONTROLS = [
  { id: "find-exec-grep", command: ({ root }) => `find ${root} -exec grep -l foo {} +` },
  { id: "find-exec-rm-files-only", command: ({ root }) => `find ${root} -type f -exec rm -f {} +` },
  { id: "find-exec-other-folder", command: ({ other }) => `find ${other} -exec rm -rf {} +` },
  { id: "find-exec-below-the-lease", command: ({ root }) => `find ${root}/sub -exec rm -rf {} +` },
  { id: "find-exec-unknown-program-on-the-lease", command: ({ root }) => `find ${root} -exec sed -i s/a/b/ {} +` },
  { id: "find-exec-read-only-above-lease", command: ({ parent }) => `find ${parent} -exec grep -l foo {} +` },
  { id: "find-exec-echo", command: ({ root }) => `find ${root} -exec echo rm -rf {} \\;` },
  { id: "find-exec-literal-other-path", command: ({ other }) => `find ${other} -exec rm -rf ${other}/x \\;` },
  { id: "find-print", command: ({ root }) => `find ${root} -name '*.md' -print` },
];
