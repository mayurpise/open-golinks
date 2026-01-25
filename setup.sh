#!/bin/bash

# Exit on error, undefined variables, and pipe failures
set -euo pipefail

# Get script directory for reliable path handling
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

# Load .env if it exists (before setting defaults so .env can override)
if [ -f .env ]; then
    # Safely source .env file, handling values with spaces and special characters
    set -a
    # shellcheck source=/dev/null
    source .env
    set +a
fi

# Configuration - DNS server can be overridden via .env or environment variable
DNS_SERVER="${DNS_SERVER:-10.18.32.145}"

# Check if Docker is available
function check_docker() {
    if ! command -v docker &> /dev/null; then
        echo "❌ Error: Docker is not installed or not in PATH"
        exit 1
    fi
    
    if ! docker info &> /dev/null; then
        echo "❌ Error: Docker daemon is not running"
        echo "   Please start Docker and try again"
        exit 1
    fi
    
    if ! command -v docker-compose &> /dev/null && ! docker compose version &> /dev/null; then
        echo "❌ Error: docker-compose is not installed or not in PATH"
        exit 1
    fi
}

function install_deps() {
    echo "🚀 Installing dependencies via Host Network (Bypassing Corporate Firewall)..."
    echo "   Using DNS server: $DNS_SERVER"
    
    # Client
    echo "📦 Installing Client dependencies..."
    if ! docker run --rm --dns "$DNS_SERVER" --network host \
        -v "${SCRIPT_DIR}/client:/app" -w /app \
        node:20-alpine npm install; then
        echo "❌ Error: Failed to install client dependencies"
        exit 1
    fi

    # Server
    echo "📦 Installing Server dependencies..."
    if ! docker run --rm --dns "$DNS_SERVER" --network host \
        -v "${SCRIPT_DIR}/server:/app" -w /app \
        node:20-alpine npm install; then
        echo "❌ Error: Failed to install server dependencies"
        exit 1
    fi
    
    echo "✅ Dependencies installed successfully!"
}

function clean() {
    echo "🧹 Cleaning node_modules and package-lock files..."
    if ! docker run --rm -v "${SCRIPT_DIR}:/app" -w /app busybox \
        sh -c "rm -rf client/node_modules server/node_modules server/package-lock.json client/package-lock.json"; then
        echo "❌ Error: Failed to clean node_modules"
        exit 1
    fi
    echo "✅ Node modules cleanup complete!"
}

function clean_docker() {
    echo "🐳 Cleaning Docker containers, volumes (including database data), and networks..."
    
    # Determine docker-compose command
    if docker compose version &> /dev/null; then
        COMPOSE_CMD="docker compose"
    else
        COMPOSE_CMD="docker-compose"
    fi
    
    # Stop and remove containers, volumes (including all data), and networks
    if ! $COMPOSE_CMD down -v --remove-orphans 2>/dev/null; then
        echo "⚠️  Warning: Some Docker resources may not have been cleaned (this is OK if nothing was running)"
    fi
    
    echo "✅ Docker cleanup complete (all data removed)!"
}

function start() {
    echo "▶️ Starting services..."
    
    # Determine docker-compose command (docker compose or docker-compose)
    if docker compose version &> /dev/null; then
        COMPOSE_CMD="docker compose"
    else
        COMPOSE_CMD="docker-compose"
    fi
    
    if ! $COMPOSE_CMD up -d --build; then
        echo "❌ Error: Failed to start services"
        exit 1
    fi
    
    echo "⏳ Waiting for services to be healthy..."
    
    # Wait for database to be healthy (max 60 seconds)
    local max_wait=60
    local elapsed=0
    while [ $elapsed -lt $max_wait ]; do
        if $COMPOSE_CMD ps db | grep -q "healthy"; then
            echo "✅ Database is healthy"
            break
        fi
        sleep 2
        elapsed=$((elapsed + 2))
        echo "   Waiting for database... (${elapsed}s)"
    done
    
    # Wait for server to be healthy (max 60 seconds)
    elapsed=0
    while [ $elapsed -lt $max_wait ]; do
        if $COMPOSE_CMD ps server | grep -q "healthy"; then
            echo "✅ Server is healthy"
            break
        fi
        sleep 2
        elapsed=$((elapsed + 2))
        echo "   Waiting for server... (${elapsed}s)"
    done
    
    echo "✅ Services started!"
    
    # Construct URLs from DOMAIN if PUBLIC_URL not set
    if [ -z "${PUBLIC_URL:-}" ] && [ -n "${DOMAIN:-}" ]; then
        PUBLIC_URL="http://${DOMAIN}"
    fi
    
    if [ -n "${PUBLIC_URL:-}" ]; then
        echo "   Visit: $PUBLIC_URL"
    else
        echo "   Dashboard: http://localhost:${CLIENT_PORT:-3000}"
        echo "   API: http://localhost:${SERVER_PORT:-8080}"
    fi
}

function stop() {
    echo "🛑 Stopping services..."
    
    # Determine docker-compose command
    if docker compose version &> /dev/null; then
        COMPOSE_CMD="docker compose"
    else
        COMPOSE_CMD="docker-compose"
    fi
    
    if ! $COMPOSE_CMD down; then
        echo "❌ Error: Failed to stop services"
        exit 1
    fi
    
    echo "✅ Services stopped!"
}

# Main Command Switch
case "${1:-}" in
    "bootstrap")
        echo "🔄 Starting Full Bootstrap..."
        echo "   This will remove ALL data including database volumes!"
        check_docker
        clean_docker
        clean
        install_deps
        start
        ;;
    "start")
        check_docker
        start
        ;;
    "stop")
        check_docker
        stop
        ;;
    "restart")
        check_docker
        stop
        start
        ;;
    "rebuild")
        check_docker
        stop
        install_deps
        start
        ;;
    "clean")
        echo "🧹 Cleaning everything (stops services, removes ALL data, Docker resources, and node_modules)..."
        echo "   ⚠️  This will remove ALL data including database volumes!"
        check_docker
        stop
        clean_docker
        clean
        echo "✅ Complete cleanup finished (all data removed)!"
        ;;
    *)
        echo "Usage: $0 {bootstrap|start|stop|restart|rebuild|clean}"
        echo ""
        echo "  bootstrap : Full clean install (Removes Docker containers/volumes, node_modules, and reinstalls - Fixes 'everything')"
        echo "  start     : Start existing containers (docker-compose up)"
        echo "  stop      : Stop all containers (docker-compose down)"
        echo "  restart   : Stop and Start"
        echo "  rebuild   : Re-install dependencies and start (Best for 'npm install fail' fixes)"
        echo "  clean     : Stop services and remove ALL data (including database), Docker resources, and node_modules"
        echo ""
        echo "Configuration:"
        echo "  DNS_SERVER: ${DNS_SERVER} (override via .env or environment variable)"
        echo ""
        exit 1
        ;;
esac
