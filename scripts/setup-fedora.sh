
#!/usr/bin/env bash

# ============================================================
# EvalSuite - Fedora Development Environment Setup
# ============================================================
#
# Platform:      Fedora Linux
# Frontend:      Next.js + TypeScript
# Backend:       Rust + Axum + Tokio
# Database:      MongoDB
# Runtime:       Docker Engine + Docker Compose
#
# Usage:
#   chmod +x scripts/setup-fedora.sh
#   ./scripts/setup-fedora.sh
#
# Notes:
#   - Run as a regular user, not root.
#   - sudo is used for system-level operations.
#   - Docker commands use sudo.
#   - npm and Cargo dependencies are installed as the user.
#   - Existing environment files are preserved.
#   - Dependency vulnerabilities are reported, not auto-fixed.
#   - No dependency versions are automatically upgraded.
#
# ============================================================

set -Eeuo pipefail

# ============================================================
# 1. Global configuration
# ============================================================

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd -- "${SCRIPT_DIR}/.." && pwd)"

BACKEND_DIR="${PROJECT_ROOT}/backend"
FRONTEND_DIR="${PROJECT_ROOT}/frontend"

DOCKER_REPO_FILE="/etc/yum.repos.d/docker-ce.repo"

REQUIRED_NODE_MAJOR=24

WARNINGS_DETECTED=0
FRONTEND_WARNINGS=0
BACKEND_WARNINGS=0

FRONTEND_AUDIT_SUMMARY="Not checked"
FRONTEND_SCRIPT_WARNING=0
BACKEND_COMPILER_WARNING=0

TEMP_DIR="$(mktemp -d)"

# ============================================================
# 2. Terminal theme
# ============================================================

# Enable ANSI colors only when connected to a terminal.
# Respect NO_COLOR for accessibility and redirected output.

if [[ -t 1 && -z "${NO_COLOR:-}" ]]; then
    RESET='\033[0m'
    BOLD='\033[1m'
    DIM='\033[2m'

    WHITE='\033[97m'
    GREY='\033[90m'
    CYAN='\033[96m'
    BLUE='\033[94m'
    GREEN='\033[92m'
    YELLOW='\033[93m'
    RED='\033[91m'
else
    RESET=''
    BOLD=''
    DIM=''

    WHITE=''
    GREY=''
    CYAN=''
    BLUE=''
    GREEN=''
    YELLOW=''
    RED=''
fi

# ============================================================
# 3. Terminal presentation utilities
# ============================================================

banner() {
    printf '\n'
    printf "${WHITE}${BOLD}"
    printf '  ███████╗██╗   ██╗ █████╗ ██╗     ███████╗██╗   ██╗██╗████████╗███████╗\n'
    printf '  ██╔════╝██║   ██║██╔══██╗██║     ██╔════╝██║   ██║██║╚══██╔══╝██╔════╝\n'
    printf '  █████╗  ██║   ██║███████║██║     ███████╗██║   ██║██║   ██║   █████╗\n'
    printf '  ██╔══╝  ╚██╗ ██╔╝██╔══██║██║     ╚════██║██║   ██║██║   ██║   ██╔══╝\n'
    printf '  ███████╗ ╚████╔╝ ██║  ██║███████╗███████║╚██████╔╝██║   ██║   ███████╗\n'
    printf '  ╚══════╝  ╚═══╝  ╚═╝  ╚═╝╚══════╝╚══════╝ ╚═════╝ ╚═╝   ╚═╝   ╚══════╝\n'
    printf "${RESET}"
    printf "  ${GREY}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${RESET}\n"
    printf "  ${CYAN}SYSTEM SETUP${RESET} ${GREY}•${RESET} Fedora Linux ${GREY}•${RESET} Development Environment\n"
    printf "  ${GREY}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${RESET}\n\n"
}

section() {
    printf '\n'
    printf "  ${GREY}┌─${RESET} ${WHITE}${BOLD}%s${RESET}\n" "$1"
    printf "  ${GREY}└────────────────────────────────────────────────────────${RESET}\n"
}

log() {
    printf "  ${CYAN}»${RESET}  %s\n" "$1"
}

success() {
    printf "  ${GREEN}${BOLD}✓${RESET}  %s\n" "$1"
}

warn() {
    WARNINGS_DETECTED=$((WARNINGS_DETECTED + 1))
    printf "  ${YELLOW}${BOLD}!${RESET}  ${YELLOW}%s${RESET}\n" "$1" >&2
}

die() {
    printf "  ${RED}${BOLD}✗${RESET}  ${RED}%s${RESET}\n" "$1" >&2
    exit 1
}

cleanup() {
    if [[ -n "${TEMP_DIR:-}" && -d "${TEMP_DIR}" ]]; then
        rm -rf -- "${TEMP_DIR}"
    fi
}

on_error() {
    local exit_code=$?
    local line_number=$1

    printf '\n'
    printf "  ${RED}${BOLD}✗ INSTALLATION FAILED${RESET}\n"
    printf "  ${GREY}Line: %s | Exit code: %s${RESET}\n" \
        "$line_number" "$exit_code" >&2

    exit "$exit_code"
}

trap cleanup EXIT
trap 'on_error "$LINENO"' ERR

# ============================================================
# 4. Environment validation
# ============================================================

banner
section "01 / ENVIRONMENT VALIDATION"

log "Checking execution privileges..."

if [[ "${EUID}" -eq 0 ]]; then
    die "Do not run this script as root. Use your regular user."
fi

log "Checking operating system..."

if [[ ! -f /etc/fedora-release ]]; then
    die "This setup script is intended for Fedora Linux."
fi

log "Checking DNF5..."

if ! command -v dnf5 >/dev/null 2>&1; then
    die "DNF5 is required but was not found."
fi

log "Checking sudo..."

if ! command -v sudo >/dev/null 2>&1; then
    die "sudo is required but was not found."
fi

log "Checking project directories..."

[[ -d "${PROJECT_ROOT}" ]] ||
    die "Project root not found."

[[ -d "${BACKEND_DIR}" ]] ||
    die "Backend directory not found."

[[ -d "${FRONTEND_DIR}" ]] ||
    die "Frontend directory not found."

log "Authenticating sudo..."

sudo -v

success "Environment validation completed."

# ============================================================
# 5. System dependencies
# ============================================================

section "02 / SYSTEM DEPENDENCIES"

log "Installing system development dependencies..."

sudo dnf5 install -y \
    gcc \
    gcc-c++ \
    make \
    pkgconf-pkg-config \
    git \
    curl \
    wget \
    ca-certificates \
    openssl-devel \
    dnf5-plugins

success "System dependencies installed."

# ============================================================
# 6. Node.js and npm
# ============================================================

section "03 / NODE.JS AND NPM"

log "Checking Node.js installation..."

if command -v node >/dev/null 2>&1; then

    NODE_VERSION="$(node -p 'process.versions.node')"
    NODE_MAJOR="${NODE_VERSION%%.*}"

    if [[ "${NODE_MAJOR}" != "${REQUIRED_NODE_MAJOR}" ]]; then
        die "Node.js ${REQUIRED_NODE_MAJOR} is required. Found ${NODE_VERSION}. Resolve the existing installation first."
    fi

    success "Node.js ${NODE_VERSION} is already installed."

else

    log "Installing Node.js 24..."

    sudo dnf5 install -y \
        nodejs24-bin \
        nodejs24-npm

fi

command -v node >/dev/null 2>&1 ||
    die "Node.js installation failed."

NODE_VERSION="$(node -p 'process.versions.node')"
NODE_MAJOR="${NODE_VERSION%%.*}"

[[ "${NODE_MAJOR}" == "${REQUIRED_NODE_MAJOR}" ]] ||
    die "Expected Node.js 24, found ${NODE_VERSION}."

if ! command -v npm >/dev/null 2>&1; then

    log "Installing npm..."

    sudo dnf5 install -y nodejs24-npm

fi

command -v npm >/dev/null 2>&1 ||
    die "npm installation failed."

success "Node.js ${NODE_VERSION} and npm are available."

# ============================================================
# 7. Docker repository
# ============================================================

section "04 / DOCKER REPOSITORY"

log "Checking Docker repository configuration..."

if [[ ! -f "${DOCKER_REPO_FILE}" ]]; then

    log "Adding Docker's official Fedora repository..."

    sudo dnf5 config-manager addrepo \
        --from-repofile=https://download.docker.com/linux/fedora/docker-ce.repo

else

    success "Docker repository is already configured."

fi

success "Docker repository configuration completed."

# ============================================================
# 8. Docker Engine and Docker Compose
# ============================================================

section "05 / DOCKER ENGINE AND COMPOSE"

log "Installing Docker Engine and Docker Compose..."

sudo dnf5 install -y \
    docker-ce \
    docker-ce-cli \
    containerd.io \
    docker-buildx-plugin \
    docker-compose-plugin

log "Enabling and starting Docker..."

sudo systemctl enable --now docker

log "Verifying Docker daemon..."

sudo docker info >/dev/null

log "Verifying Docker Compose..."

sudo docker compose version >/dev/null

success "Docker Engine and Docker Compose are ready."

# ============================================================
# 9. Rust toolchain
# ============================================================

section "06 / RUST TOOLCHAIN"

log "Checking Rust installation..."

# Case 1: Existing rustup-managed installation.

if command -v rustup >/dev/null 2>&1; then

    log "Using the existing rustup installation..."

    if [[ -f "${HOME}/.cargo/env" ]]; then
        # shellcheck disable=SC1091
        source "${HOME}/.cargo/env"
    fi

    rustup toolchain install stable
    rustup default stable

    rustup component add rustfmt clippy

# Case 2: Existing Fedora-managed installation.

elif command -v cargo >/dev/null 2>&1 &&
     command -v rustc >/dev/null 2>&1; then

    log "Using the existing Fedora-managed Rust installation..."

    if ! command -v rustfmt >/dev/null 2>&1; then
        log "Installing rustfmt..."
        sudo dnf5 install -y rustfmt
    fi

    if ! cargo clippy --version >/dev/null 2>&1; then
        log "Installing Clippy..."
        sudo dnf5 install -y clippy
    fi

# Case 3: No existing Rust installation.

else

    log "Installing Rust through rustup..."

    curl --proto '=https' --tlsv1.2 -sSf \
        https://sh.rustup.rs | sh -s -- -y

    if [[ -f "${HOME}/.cargo/env" ]]; then
        # shellcheck disable=SC1091
        source "${HOME}/.cargo/env"
    fi

    rustup toolchain install stable
    rustup default stable

    rustup component add rustfmt clippy

fi

command -v cargo >/dev/null 2>&1 ||
    die "Cargo is not available."

command -v rustc >/dev/null 2>&1 ||
    die "Rust compiler is not available."

cargo --version
rustc --version

success "Rust toolchain is ready."

# ============================================================
# 10. Environment configuration
# ============================================================

section "07 / ENVIRONMENT CONFIGURATION"

log "Initializing project environment files..."

# Create local environment files from example templates.
# Existing environment files are never overwritten.

if [[ -f "${BACKEND_DIR}/.env.example" ]]; then

    if [[ ! -f "${BACKEND_DIR}/.env" ]]; then

        install -m 600 \
            "${BACKEND_DIR}/.env.example" \
            "${BACKEND_DIR}/.env"

        success "Backend environment file created."

    else

        success "Backend environment file already exists."

    fi

else

    warn "Backend .env.example was not found."

fi

if [[ -f "${FRONTEND_DIR}/.env.example" ]]; then

    if [[ ! -f "${FRONTEND_DIR}/.env.local" ]]; then

        install -m 600 \
            "${FRONTEND_DIR}/.env.example" \
            "${FRONTEND_DIR}/.env.local"

        success "Frontend environment file created."

    else

        success "Frontend environment file already exists."

    fi

else

    warn "Frontend .env.example was not found."

fi

# ============================================================
# 11. Frontend dependencies and validation
# ============================================================

section "08 / FRONTEND DEPENDENCIES"

NPM_INSTALL_LOG="${TEMP_DIR}/npm-install.log"
NPM_AUDIT_REPORT="${TEMP_DIR}/npm-audit.json"

log "Installing frontend dependencies..."

if (
    cd "${FRONTEND_DIR}"
    npm install
) >"${NPM_INSTALL_LOG}" 2>&1; then

    success "Frontend dependencies installed."

else

    NPM_STATUS=$?

    cat "${NPM_INSTALL_LOG}" >&2

    die "Frontend dependency installation failed (exit code ${NPM_STATUS})."

fi

# ------------------------------------------------------------
# Check for install scripts requiring approval
# ------------------------------------------------------------

if grep -qi "not yet covered by allowScripts" \
    "${NPM_INSTALL_LOG}"; then

    FRONTEND_WARNINGS=$((FRONTEND_WARNINGS + 1))
    FRONTEND_SCRIPT_WARNING=1

    warn "Some dependency install scripts require approval."

    grep -E 'npm warn install-scripts[[:space:]]+[^[:space:]]+@' \
        "${NPM_INSTALL_LOG}" |
        sed 's/npm warn install-scripts[[:space:]]*/  /' || true

    log "Inspect with: cd frontend && npm install-scripts ls"

fi

# ------------------------------------------------------------
# Frontend security audit
# ------------------------------------------------------------

log "Auditing frontend dependencies..."

# Run the audit inside frontend/.
# npm audit exits non-zero when vulnerabilities are found.
# This is an expected audit result, not an installation failure.

if (
    cd "${FRONTEND_DIR}"
    npm audit --json
) >"${NPM_AUDIT_REPORT}" 2>/dev/null; then

    AUDIT_EXIT=0

else

    AUDIT_EXIT=$?

fi

# Parse npm audit JSON using Node.js.

AUDIT_RESULT="$(node - "${NPM_AUDIT_REPORT}" <<'NODE'
const fs = require("node:fs");

try {
    const report = JSON.parse(
        fs.readFileSync(process.argv[2], "utf8")
    );

    const vulnerabilities =
        report.metadata?.vulnerabilities;

    if (!vulnerabilities) {
        console.log("unknown|Audit report unavailable");
        process.exit(0);
    }

    const total = vulnerabilities.total ?? 0;

    const details = [
        ["critical", vulnerabilities.critical ?? 0],
        ["high", vulnerabilities.high ?? 0],
        ["moderate", vulnerabilities.moderate ?? 0],
        ["low", vulnerabilities.low ?? 0],
        ["info", vulnerabilities.info ?? 0],
    ]
        .filter(([, count]) => count > 0)
        .map(([severity, count]) => `${count} ${severity}`)
        .join(", ");

    console.log(`${total}|${details || "No vulnerabilities found"}`);
} catch {
    console.log("unknown|Audit report unavailable");
}
NODE
)"

IFS='|' read -r AUDIT_TOTAL AUDIT_DETAILS <<< "${AUDIT_RESULT}"

FRONTEND_AUDIT_SUMMARY="${AUDIT_DETAILS}"

if [[ "${AUDIT_TOTAL}" == "unknown" ]]; then

    FRONTEND_WARNINGS=$((FRONTEND_WARNINGS + 1))

    warn "Could not determine frontend vulnerability status."
    log "Run manually: cd frontend && npm audit"

elif (( AUDIT_TOTAL > 0 )); then

    FRONTEND_WARNINGS=$((FRONTEND_WARNINGS + 1))

    warn "${AUDIT_TOTAL} frontend vulnerabilities detected."
    warn "${AUDIT_DETAILS}"
    log "Review with: cd frontend && npm audit"

else

    success "No frontend dependency vulnerabilities detected."

fi

# npm audit exit code is retained for diagnostics.
# Vulnerability findings do not automatically stop setup.
if (( AUDIT_EXIT > 1 )); then
    log "npm audit returned exit code ${AUDIT_EXIT}; review its report."
fi

# ------------------------------------------------------------
# Frontend funding information
# ------------------------------------------------------------

if grep -q 'packages are looking for funding' "${NPM_INSTALL_LOG}"; then
    log "Some dependencies accept funding: cd frontend && npm fund"
fi

# ------------------------------------------------------------
# Frontend validation status
# ------------------------------------------------------------

if (( FRONTEND_WARNINGS > 0 )); then

    warn "Frontend dependencies installed with warnings."

else

    success "Frontend dependencies installed and verified."

fi

# ============================================================
# 12. Backend dependencies and validation
# ============================================================

section "09 / BACKEND DEPENDENCIES"

CARGO_FETCH_LOG="${TEMP_DIR}/cargo-fetch.log"
CARGO_CHECK_LOG="${TEMP_DIR}/cargo-check.log"

# ------------------------------------------------------------
# Fetch dependencies
# ------------------------------------------------------------

log "Fetching Rust backend dependencies..."

if (
    cd "${BACKEND_DIR}"
    cargo fetch
) >"${CARGO_FETCH_LOG}" 2>&1; then

    success "Backend dependencies fetched."

else

    CARGO_STATUS=$?

    cat "${CARGO_FETCH_LOG}" >&2

    die "Backend dependency fetch failed (exit code ${CARGO_STATUS})."

fi

# ------------------------------------------------------------
# Compile-check the backend
# ------------------------------------------------------------

log "Checking backend compilation..."

if (
    cd "${BACKEND_DIR}"
    cargo check --locked
) >"${CARGO_CHECK_LOG}" 2>&1; then

    success "Backend compilation check passed."

else

    CARGO_STATUS=$?

    cat "${CARGO_CHECK_LOG}" >&2

    die "Backend compilation check failed (exit code ${CARGO_STATUS})."

fi

# ------------------------------------------------------------
# Detect Rust compiler warnings
# ------------------------------------------------------------

if grep -q '^warning:' "${CARGO_CHECK_LOG}"; then

    BACKEND_WARNINGS=$((BACKEND_WARNINGS + 1))
    BACKEND_COMPILER_WARNING=1

    warn "Rust compiler warnings were detected."

    grep '^warning:' "${CARGO_CHECK_LOG}" |
        sed 's/^/  /' || true

    log "Review with: cd backend && cargo check"

else

    success "No Rust compiler warnings detected."

fi

# ------------------------------------------------------------
# Backend validation status
# ------------------------------------------------------------

if (( BACKEND_WARNINGS > 0 )); then

    warn "Backend validation completed with warnings."

else

    success "Backend dependencies and compilation verified."

fi

# ============================================================
# 13. Installation verification
# ============================================================

section "10 / INSTALLATION VERIFICATION"

log "Verifying installed development tools..."

printf '\n'
printf "  ${GREY}%-20s${RESET} %s\n" "Node.js" "$(node --version)"
printf "  ${GREY}%-20s${RESET} %s\n" "npm" "$(npm --version)"
printf "  ${GREY}%-20s${RESET} %s\n" "Rust" "$(rustc --version)"
printf "  ${GREY}%-20s${RESET} %s\n" "Cargo" "$(cargo --version)"
printf "  ${GREY}%-20s${RESET} %s\n" "Docker" "$(sudo docker --version)"
printf "  ${GREY}%-20s${RESET} %s\n" "Docker Compose" "$(sudo docker compose version)"
printf '\n'

success "Development toolchain verification completed."

# ============================================================
# 14. Setup completion
# ============================================================

section "11 / SETUP COMPLETE"

printf '\n'

if (( WARNINGS_DETECTED > 0 )); then

    printf "  ${YELLOW}${BOLD}! EVALSUITE SETUP COMPLETED WITH WARNINGS${RESET}\n"
    printf "  ${GREY}%s warning(s) require review.${RESET}\n" "${WARNINGS_DETECTED}"

else

    printf "  ${GREEN}${BOLD}✓ EVALSUITE SETUP COMPLETE${RESET}\n"
    printf "  ${GREY}All installation and validation stages passed.${RESET}\n"

fi

printf '\n'
printf "  ${WHITE}${BOLD}PROJECT${RESET}\n"
printf "  ${GREY}------------------------------------------------------${RESET}\n"

printf "  ${CYAN}Frontend${RESET}       Next.js\n"
printf "  ${CYAN}Backend${RESET}        Rust + Axum\n"
printf "  ${CYAN}Database${RESET}       MongoDB\n"
printf "  ${CYAN}Runtime${RESET}        Docker Engine + Docker Compose\n"

printf '\n'
printf "  ${WHITE}${BOLD}DEFAULT ADMINISTRATOR CREDENTIALS${RESET}\n"
printf "  ${GREY}------------------------------------------------------${RESET}\n"

printf "  ${CYAN}Email${RESET}          admin@evalsuite.local\n"
printf "  ${CYAN}Password${RESET}      Admin@12345\n"

printf '\n'
printf "  ${WHITE}${BOLD}LOGIN${RESET}\n"
printf "  ${GREY}------------------------------------------------------${RESET}\n"

printf "  ${BLUE}http://localhost:3000/login${RESET}\n"

printf '\n'
printf "  ${WHITE}${BOLD}DEVELOPMENT STARTUP${RESET}\n"
printf "  ${GREY}------------------------------------------------------${RESET}\n"

printf "  ${GREEN}01${RESET}  Start MongoDB:\n"
printf "      ${WHITE}sudo docker compose up -d mongo${RESET}\n\n"

printf "  ${GREEN}02${RESET}  Start the Rust backend:\n"
printf "      ${WHITE}cd backend && sudo cargo run${RESET}\n\n"

printf "  ${GREEN}03${RESET}  Start the Next.js frontend:\n"
printf "      ${WHITE}cd frontend && sudo npm run dev${RESET}\n"

printf '\n'
printf "  ${WHITE}${BOLD}FRONTEND VALIDATION${RESET}\n"
printf "  ${GREY}------------------------------------------------------${RESET}\n"

if (( FRONTEND_WARNINGS > 0 )); then

    printf "  ${YELLOW}${BOLD}! COMPLETED WITH WARNINGS${RESET}\n"
    printf "  ${YELLOW}  Vulnerabilities: %s${RESET}\n" "${FRONTEND_AUDIT_SUMMARY}"

    if (( FRONTEND_SCRIPT_WARNING > 0 )); then
        printf "  ${YELLOW}  Install-script approval required.${RESET}\n"
    fi

    printf "  ${GREY}  Review frontend dependencies before deployment.${RESET}\n"

else

    printf "  ${GREEN}${BOLD}✓ ALL CHECKS PASSED${RESET}\n"

fi

printf '\n'
printf "  ${WHITE}${BOLD}BACKEND VALIDATION${RESET}\n"
printf "  ${GREY}------------------------------------------------------${RESET}\n"

if (( BACKEND_WARNINGS > 0 )); then

    printf "  ${YELLOW}${BOLD}! COMPLETED WITH WARNINGS${RESET}\n"
    printf "  ${YELLOW}  Rust compiler warnings detected.${RESET}\n"
    printf "  ${GREY}  Review backend compilation before deployment.${RESET}\n"

else

    printf "  ${GREEN}${BOLD}✓ ALL CHECKS PASSED${RESET}\n"

fi

printf "  ${GREY}------------------------------------------------------${RESET}\n"

printf "  ${BLUE}http://localhost:3000${RESET}\n"

printf '\n'
printf "  ${YELLOW}${BOLD}! IMPORTANT${RESET}\n"
printf "  ${GREY}------------------------------------------------------${RESET}\n"

printf "  ${YELLOW}!${RESET} Change the default administrator password after first login.\n"
printf "  ${YELLOW}!${RESET} Keep .env and .env.local out of version control.\n"
printf "  ${YELLOW}!${RESET} Never commit production secrets or credentials.\n"
printf "  ${YELLOW}!${RESET} The default administrator account must be provisioned\n"
printf "    by the application's database initialization/bootstrap\n"
printf "    logic; this setup script does not create database users.\n"

printf '\n'
printf "  ${GREEN}${BOLD}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${RESET}\n"

if (( WARNINGS_DETECTED > 0 )); then
    printf "  ${YELLOW}${BOLD}                  REVIEW WARNINGS BEFORE DEPLOYMENT${RESET}\n"
else
    printf "  ${GREEN}${BOLD}                       READY TO DEVELOP ✓${RESET}\n"
fi

printf "  ${GREEN}${BOLD}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${RESET}\n"
printf '\n'
