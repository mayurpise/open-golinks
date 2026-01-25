# Open GoLinks

A modern, open-source internal URL shortener service for teams. Create memorable shortlinks like `go/meet` or `go/jira` that are easy to share and type.

![Open GoLinks Dashboard](assets/open-golinks-dashboard.png)

**Features:**
- 🎨 Spotlight-style command palette interface
- ⌨️ Keyboard-first design (Cmd+K / Ctrl+K)
- 📊 Hit tracking and analytics
- 📥 Export/Import links (CSV & JSON)
- 🔍 Real-time search
- 🐳 Docker-ready deployment

## Quick Start

### Prerequisites
- Docker & Docker Compose

### Installation

1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd open-golinks
   ```

2. **Create environment file**
   ```bash
   cp .env.example .env
   ```
   Edit `.env` if you need to change defaults (see [Configuration](#configuration)).

3. **Bootstrap and start services**
   ```bash
   ./setup.sh bootstrap
   ```
   
   This will:
   - Clean all existing data and dependencies
   - Install fresh dependencies
   - Start all services

4. **Access the application**
   - **Dashboard**: http://localhost:3000 (or your configured `PUBLIC_URL`)
   - **API**: http://localhost:80 (or your configured `SERVER_PORT`)

That's it! The application is now running.

### Alternative: Manual Start

If you prefer to start services manually:
```bash
docker-compose up --build
```

## Usage

### Creating Links

1. Open the dashboard at http://localhost:3000 (or your configured `PUBLIC_URL`)
2. Click **"Create New"** or press `Cmd+K` / `Ctrl+K`
3. Enter a keyword (e.g., `meet`) and target URL
4. Click **"Create Link"**

### Using Links

Once created, visit `http://localhost:80/your-keyword` (or your configured domain) to be redirected to the target URL.

### Managing Links

- **Search**: Type in the search bar or press `Cmd+K` / `Ctrl+K`
- **Copy**: Click the copy icon on any link card
- **Delete**: Click the trash icon on any link card
- **Export**: Click **"Export"** to download all links as CSV
- **Import**: Click **"Import"** to upload links from CSV or JSON

## Configuration

Environment variables are configured in `.env` (copy from `.env.example`):

| Variable | Description | Default |
|----------|-------------|---------|
| `SERVER_PORT` | Server port mapping | `80` |
| `CLIENT_PORT` | Client port mapping | `3000` |
| `MYSQL_USER` | MySQL username | `golinksuser` |
| `MYSQL_PASSWORD` | MySQL password | `golinkpassword` |
| `MYSQL_DATABASE` | Database name | `golinks` |
| `MYSQL_ROOT_PASSWORD` | MySQL root password | `golinkpassword` |
| `DNS_SERVER` | DNS server for npm install (bypasses corporate firewall) | `10.18.32.145` |
| `DOMAIN` | Domain for the service (used by vite.config.ts) | `go.eng.example.com` |
| `PUBLIC_URL` | Public service URL | `http://go.eng.example.com` |
| `DASHBOARD_URL` | Dashboard URL | `http://go.eng.example.com` |
| `CERT_VOLUME_PATH` | Certificate directory name for volume mount | `_.eng.example.com` |
| `CERT_KEY_FILENAME` | SSL certificate key filename | `_star_.eng.example.com.key` |

**⚠️ Important**: 
- Change default passwords in production!
- Update `DOMAIN`, `PUBLIC_URL`, `DASHBOARD_URL`, and certificate paths for your environment

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/links?search={query}&page={page}&limit={limit}` | List/search links (paginated) |
| `POST` | `/api/links` | Create a new link |
| `DELETE` | `/api/links/:id` | Delete a link |
| `GET` | `/api/links/export?format={csv\|json}` | Export all links |
| `POST` | `/api/links/import` | Import links from CSV/JSON |
| `GET` | `/:keyword` | Redirect to URL (increments hit counter) |
| `GET` | `/health` | Health check endpoint |

### Example: Create Link
```bash
curl -X POST http://localhost:80/api/links \
  -H "Content-Type: application/json" \
  -d '{"keyword": "meet", "url": "https://meet.google.com/abc-xyz"}'
```

## Enterprise Deployment

To enable `go/keyword` URLs across your organization:

### 1. Deploy the Stack

Deploy to a server with a static IP address inside your corporate network.

### 2. Configure DNS

Add a DNS A record in your internal DNS server:
- **Type**: A Record
- **Name**: `go`
- **Value**: `<YOUR_SERVER_IP>`

This allows `go/keyword` to resolve to your server.

### 3. Configure Ports

Ensure the server container maps to port 80:
```yaml
server:
  ports:
    - "80:80"  # Map host port 80 to container port 80
```

### 4. Update Environment Variables

Update the following variables in `.env` for your production domain:
- `DOMAIN`: Your production domain (e.g., `go.yourcompany.com`)
- `PUBLIC_URL`: Full public URL (e.g., `http://go.yourcompany.com`)
- `DASHBOARD_URL`: Dashboard URL (e.g., `http://go.yourcompany.com`)
- `CERT_VOLUME_PATH`: Certificate directory path (if using HTTPS)
- `CERT_KEY_FILENAME`: SSL certificate key filename (if using HTTPS)

### 5. (Optional) Search Domain

Add your company domain (e.g., `acme.com`) to employee laptop search domains (via DHCP) to enable typing just `go` instead of `go.acme.com`.

## Tech Stack

- **Frontend**: React 19, Vite, TypeScript, TailwindCSS v4, Framer Motion
- **Backend**: Node.js 20, Express, TypeScript, TypeORM
- **Database**: MySQL 8.0
- **Infrastructure**: Docker Compose

## Setup Script

The `setup.sh` script provides convenient commands for managing the service:

| Command | Description |
|---------|-------------|
| `./setup.sh bootstrap` | Full clean install (removes all data, reinstalls dependencies, starts services) |
| `./setup.sh start` | Start existing containers |
| `./setup.sh stop` | Stop all containers |
| `./setup.sh restart` | Stop and start services |
| `./setup.sh rebuild` | Re-install dependencies and start (best for npm install failures) |
| `./setup.sh clean` | Stop services and remove ALL data, Docker resources, and node_modules |

**Note**: The `bootstrap` and `clean` commands will remove all database data. Use with caution!

## Development

### Using Setup Script (Recommended)

The setup script handles dependency installation via Docker to bypass corporate firewall restrictions:

```bash
# Full bootstrap (clean install)
./setup.sh bootstrap

# Or manual steps:
./setup.sh clean      # Clean everything
./setup.sh start      # Start services
```

### Manual Development

If you prefer to develop without Docker:

#### Client Development
```bash
cd client
npm install
npm run dev
```

#### Server Development
```bash
cd server
npm install
npm run dev
```

### Building for Production
```bash
# Client
cd client
npm run build

# Server
cd server
npm run build
npm start
```

## Architecture

The application consists of three Docker services:

1. **`client`**: React SPA (Vite dev server or Nginx in production)
2. **`server`**: Express API with redirect logic
3. **`db`**: MySQL 8.0 database

## How It Works

1. **Link Creation**: User creates a keyword → URL mapping via the dashboard
2. **Storage**: Mapping is saved to MySQL database
3. **Redirection**: 
   - User visits `go/keyword`
   - Server looks up keyword in database
   - If found: 302 redirect to target URL + increment hit counter
   - If not found: redirect to dashboard with search query

## License

[Add your license here]

## Contributing

[Add contribution guidelines here]
