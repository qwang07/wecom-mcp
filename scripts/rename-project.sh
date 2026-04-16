#!/usr/bin/env bash
# rename-project.sh — Rename wecom-drive-mcp to wecom-mcp everywhere
#
# Usage:
#   cd ~/Documents/Github/wecom-drive-mcp   (or wecom-mcp if partially done)
#   bash scripts/rename-project.sh           # execute
#   bash scripts/rename-project.sh --dry-run # preview only
#
# Idempotent: already-completed steps are skipped.
# Must run AFTER exiting Claude Code session (cwd and DB locks released).

set -euo pipefail

OLD_NAME="wecom-drive-mcp"
NEW_NAME="wecom-mcp"
OLD_DIR="$HOME/Documents/Github/$OLD_NAME"
NEW_DIR="$HOME/Documents/Github/$NEW_NAME"
OLD_CLAUDE_PROJECT="$HOME/.claude/projects/-Users-qwang-Documents-Github-$OLD_NAME"
NEW_CLAUDE_PROJECT="$HOME/.claude/projects/-Users-qwang-Documents-Github-$NEW_NAME"
CLAUDE_MEM_DB="$HOME/.claude-mem/claude-mem.db"

DRY_RUN=false
[[ "${1:-}" == "--dry-run" ]] && DRY_RUN=true

log()  { echo "[rename] $*"; }
skip() { echo "[skip]   $* (already done)"; }
dry()  { echo "[dry]    would: $*"; }

run_or_dry() {
  if $DRY_RUN; then
    dry "$*"
  else
    eval "$@"
  fi
}

# ---------- Step 1: Rename code directory ----------

log "Step 1: Code directory"
if [[ -d "$OLD_DIR" && ! -d "$NEW_DIR" ]]; then
  run_or_dry "mv '$OLD_DIR' '$NEW_DIR'"
  log "  $OLD_DIR -> $NEW_DIR"
elif [[ -d "$NEW_DIR" && ! -d "$OLD_DIR" ]]; then
  skip "directory already renamed to $NEW_DIR"
elif [[ -d "$NEW_DIR" && -d "$OLD_DIR" ]]; then
  log "  ERROR: both $OLD_DIR and $NEW_DIR exist. Resolve manually."
  exit 1
else
  log "  ERROR: neither directory found."
  exit 1
fi

# ---------- Step 2: Rename Claude Code project history ----------

log "Step 2: Claude Code project history"
if [[ -d "$OLD_CLAUDE_PROJECT" && ! -d "$NEW_CLAUDE_PROJECT" ]]; then
  run_or_dry "mv '$OLD_CLAUDE_PROJECT' '$NEW_CLAUDE_PROJECT'"
  log "  renamed Claude project dir"
elif [[ -d "$NEW_CLAUDE_PROJECT" && ! -d "$OLD_CLAUDE_PROJECT" ]]; then
  skip "Claude project dir already renamed"
elif [[ ! -d "$OLD_CLAUDE_PROJECT" && ! -d "$NEW_CLAUDE_PROJECT" ]]; then
  log "  WARN: no Claude project dir found (first-time project?). Skipping."
else
  log "  ERROR: both old and new Claude project dirs exist. Resolve manually."
  exit 1
fi

# ---------- Step 3: Update auto-memory content ----------

log "Step 3: Auto-memory content"
MEMORY_FILE="$NEW_CLAUDE_PROJECT/memory/MEMORY.md"
if [[ -f "$MEMORY_FILE" ]]; then
  if grep -q "WeCom Drive MCP Server" "$MEMORY_FILE" 2>/dev/null; then
    run_or_dry "sed -i '' 's/WeCom Drive MCP Server/WeCom MCP Server/g' '$MEMORY_FILE'"
    log "  updated MEMORY.md title"
  else
    skip "MEMORY.md already updated"
  fi
else
  log "  WARN: $MEMORY_FILE not found. Skipping."
fi

# ---------- Step 4: Update claude-mem SQLite ----------

log "Step 4: claude-mem database"
if [[ -f "$CLAUDE_MEM_DB" ]]; then
  # Check if old project name exists
  OLD_COUNT=$(sqlite3 "$CLAUDE_MEM_DB" "SELECT COUNT(*) FROM observations WHERE project='$OLD_NAME';" 2>/dev/null || echo "0")
  if [[ "$OLD_COUNT" -gt 0 ]]; then
    if $DRY_RUN; then
      dry "update $OLD_COUNT observations + related tables in claude-mem.db"
    else
      sqlite3 "$CLAUDE_MEM_DB" <<SQL
UPDATE observations      SET project='$NEW_NAME' WHERE project='$OLD_NAME';
UPDATE user_prompts      SET project='$NEW_NAME' WHERE project='$OLD_NAME';
UPDATE session_summaries SET project='$NEW_NAME' WHERE project='$OLD_NAME';
SQL
      log "  updated claude-mem.db ($OLD_COUNT observations migrated)"
    fi
  else
    skip "no '$OLD_NAME' entries in claude-mem.db"
  fi
else
  log "  WARN: claude-mem.db not found at $CLAUDE_MEM_DB. Skipping."
fi

# ---------- Step 5: Verification ----------

log "Step 5: Verification"
if ! $DRY_RUN; then
  VERIFY_DIR="$NEW_DIR"
  [[ ! -d "$VERIFY_DIR" ]] && VERIFY_DIR="$OLD_DIR"

  if [[ -d "$NEW_DIR" ]]; then
    log "  [OK] $NEW_DIR exists"
  else
    log "  [FAIL] $NEW_DIR does not exist"
  fi

  if [[ ! -d "$OLD_DIR" ]]; then
    log "  [OK] $OLD_DIR removed"
  else
    log "  [FAIL] $OLD_DIR still exists"
  fi

  if [[ -d "$NEW_CLAUDE_PROJECT" ]]; then
    log "  [OK] Claude project dir migrated"
  fi

  log ""
  log "Done. Next steps:"
  log "  cd $NEW_DIR"
  log "  bun run typecheck && bun test"
  log "  # Open Claude Code with the new path"
else
  log ""
  log "Dry run complete. Run without --dry-run to execute."
fi
