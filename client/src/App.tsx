import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { Search, Plus, Trash2, Copy, Sparkles, Command, Download, Upload } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { Helmet } from "react-helmet-async";

// --- Types ---
interface Link {
  id: number;
  keyword: string;
  url: string;
  hits: number;
}

interface ApiError {
  response?: {
    data?: {
      error?: string;
      code?: string;
    };
  };
  message?: string;
}

// --- API ---
// Use relative path if VITE_API_URL is not set or is just "/api"
// This allows the API to work regardless of the domain/port
function getApiBaseURL(): string {
  const envUrl = import.meta.env.VITE_API_URL;
  if (!envUrl || envUrl === '/api') {
    // Use relative path - works with same-origin requests
    return '/api';
  }
  // Use full URL if provided
  return envUrl.endsWith('/api') ? envUrl : `${envUrl}/api`;
}

const api = axios.create({
  baseURL: getApiBaseURL(),
});

// --- Components ---

// 1. Spotlight Search
function Spotlight({ onSearch }: { onSearch: (q: string) => void }) {
  const [query, setQuery] = useState("");

  useEffect(() => {
    onSearch(query);
  }, [query, onSearch]);

  return (
    <div className="relative w-full max-w-2xl mx-auto mb-12 group">
      <div className="absolute inset-0 bg-blue-500/20 rounded-2xl blur-xl group-hover:bg-blue-500/30 transition-all duration-500" />
      <div className="relative bg-gray-900/80 backdrop-blur-md border border-gray-700/50 rounded-2xl shadow-2xl overflow-hidden flex items-center p-4">
        <Search className="w-6 h-6 text-gray-400 mr-4" />
        <input
          autoFocus
          type="text"
          aria-label="Search links or type a command"
          placeholder="Search links or type a command..."
          className="bg-transparent border-none outline-none text-xl text-white w-full placeholder-gray-500"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="hidden sm:flex items-center gap-2 text-xs text-gray-500 font-mono border border-gray-700 rounded px-2 py-1">
          <Command className="w-3 h-3" /> K
        </div>
      </div>
    </div>
  );
}

// 2. Link Card
function LinkCard({ link, onDelete }: { link: Link; onDelete: (id: number) => void }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(`http://go/${link.keyword}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <motion.article
      layout
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9 }}
      className="group bg-gray-800/50 backdrop-blur border border-gray-700/50 hover:border-blue-500/50 rounded-xl p-4 transition-all hover:shadow-lg hover:shadow-blue-500/10 flex items-center justify-between"
    >
      <div className="flex-1 min-w-0 mr-4">
        <div className="flex items-center gap-2 mb-1">
          <span className="text-lg font-bold text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-cyan-400">
            go/{link.keyword}
          </span>
          {copied && (
            <motion.span
              initial={{ opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              className="text-xs text-green-400 font-medium"
            >
              Copied!
            </motion.span>
          )}
        </div>
        <p className="text-sm text-gray-400 truncate">{link.url}</p>
      </div>

      <div className="flex items-center gap-3 opacity-0 group-hover:opacity-100 transition-opacity">
        <div className="px-2 py-1 bg-gray-700/50 rounded text-xs text-gray-400 font-mono">
          {link.hits} hits
        </div>
        <button
          onClick={handleCopy}
          aria-label={`Copy link for ${link.keyword}`}
          className="p-2 hover:bg-gray-700 rounded-lg text-gray-400 hover:text-white transition-colors"
          title="Copy Link"
        >
          <Copy className="w-4 h-4" />
        </button>
        <button
          onClick={() => onDelete(link.id)}
          aria-label={`Delete link ${link.keyword}`}
          className="p-2 hover:bg-red-500/20 rounded-lg text-gray-400 hover:text-red-400 transition-colors"
          title="Delete"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </motion.article>
  );
}

// 3. Import Modal
function ImportModal({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [isImporting, setIsImporting] = useState(false);
  const [result, setResult] = useState<{ message: string; success: number; skipped: number; failed: number; errors: string[] } | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile) {
      setFile(selectedFile);
      setError("");
      setResult(null);
    }
  };

  const handleImport = async () => {
    if (!file) {
      setError("Please select a file");
      return;
    }

    setIsImporting(true);
    setError("");
    setResult(null);

    try {
      const fileContent = await file.text();
      const format = file.name.endsWith('.json') ? 'json' : 'csv';

      console.log('Importing file:', { 
        name: file.name, 
        size: file.size, 
        format,
        contentLength: fileContent.length,
        contentPreview: fileContent.substring(0, 200)
      });

      const apiUrl = getApiBaseURL();
      console.log('API Base URL:', apiUrl);
      console.log('Full import URL:', `${apiUrl}/links/import`);

      const response = await api.post('/links/import', {
        content: fileContent,
        format
      }, {
        timeout: 60000, // 60 second timeout for large files
        headers: {
          'Content-Type': 'application/json'
        }
      });

      console.log('Import response:', response.data);
      setResult(response.data);
      
      if (response.data.success > 0) {
        queryClient.invalidateQueries({ queryKey: ["links"] });
        setTimeout(() => {
          onClose();
        }, 2000);
      }
    } catch (err: any) {
      console.error('Import error details:', {
        message: err.message,
        code: err.code,
        response: err.response ? {
          status: err.response.status,
          statusText: err.response.statusText,
          data: err.response.data,
          headers: err.response.headers
        } : null,
        request: err.request ? {
          method: err.config?.method,
          url: err.config?.url,
          baseURL: err.config?.baseURL
        } : null,
        stack: err.stack
      });
      
      let errorMessage = 'Failed to import file';
      
      if (err.code === 'ECONNABORTED') {
        errorMessage = 'Request timed out. File may be too large.';
      } else if (err.code === 'ERR_NETWORK' || err.code === 'ECONNREFUSED') {
        errorMessage = 'Cannot connect to server. Please check if the server is running.';
      } else if (err.response) {
        errorMessage = err.response.data?.error || err.response.data?.message || `Server error: ${err.response.status}`;
      } else if (err.message) {
        errorMessage = err.message;
      }
      
      setError(errorMessage);
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
      />
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        className="relative w-full max-w-md bg-gray-900 border border-gray-700 rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-6">
          <h2 className="text-xl font-bold text-white mb-6 flex items-center gap-2">
            <Upload className="w-5 h-5 text-blue-400" />
            Import Links
          </h2>

          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-400 mb-2">
                Select File (CSV or JSON)
              </label>
              <input
                type="file"
                accept=".csv,.json"
                onChange={handleFileChange}
                className="w-full bg-gray-800/50 border border-gray-700 rounded-xl py-2.5 px-4 text-white text-sm file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-medium file:bg-blue-600 file:text-white hover:file:bg-blue-500 file:cursor-pointer cursor-pointer"
              />
              {file && (
                <p className="mt-2 text-xs text-gray-500">
                  Selected: {file.name} ({(file.size / 1024).toFixed(2)} KB)
                </p>
              )}
            </div>

            {error && (
              <p className="text-sm text-red-400">{error}</p>
            )}

            {result && (
              <div className="p-4 bg-gray-800/50 rounded-xl border border-gray-700">
                <p className="text-sm text-white mb-2 font-medium">{result.message}</p>
                <div className="text-xs text-gray-400 space-y-1">
                  <p>✓ Created: {result.success}</p>
                  {result.skipped > 0 && <p>⊘ Skipped: {result.skipped}</p>}
                  {result.failed > 0 && <p>✗ Failed: {result.failed}</p>}
                </div>
                {result.errors.length > 0 && (
                  <details className="mt-2">
                    <summary className="text-xs text-gray-500 cursor-pointer">Show errors</summary>
                    <ul className="mt-2 text-xs text-red-400 space-y-1 max-h-32 overflow-y-auto">
                      {result.errors.map((err, idx) => (
                        <li key={idx}>{err}</li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            )}

            <div className="flex justify-end gap-3 mt-8">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-gray-400 hover:text-white transition-colors"
              >
                {result?.success ? "Close" : "Cancel"}
              </button>
              <button
                onClick={handleImport}
                disabled={!file || isImporting}
                className="px-6 py-2 bg-blue-600 hover:bg-blue-500 text-white font-medium rounded-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isImporting ? "Importing..." : "Import"}
              </button>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

// 4. Create Modal
function CreateModal({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const [keyword, setKeyword] = useState("");
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");

  const createMutation = useMutation({
    mutationFn: (newLink: { keyword: string; url: string }) =>
      api.post("/links", newLink),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["links"] });
      onClose();
    },
    onError: (err: ApiError) => {
      setError(err.response?.data?.error || "Failed to create link");
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyword || !url) return;
    createMutation.mutate({ keyword, url });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
      />
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        className="relative w-full max-w-md bg-gray-900 border border-gray-700 rounded-2xl shadow-2xl overflow-hidden"
      >
        <div className="p-6">
          <h2 className="text-xl font-bold text-white mb-6 flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-blue-400" />
            Create New Link
          </h2>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="keyword-input" className="block text-sm font-medium text-gray-400 mb-1">
                Keyword
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 font-mono text-sm">
                  go/
                </span>
                <input
                  id="keyword-input"
                  type="text"
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value.replace(/\s+/g, "-").toLowerCase())}
                  className="w-full bg-gray-800/50 border border-gray-700 rounded-xl py-2.5 pl-10 pr-4 text-white placeholder-gray-600 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-all outline-none"
                  placeholder="meet"
                  autoFocus
                />
              </div>
            </div>

            <div>
              <label htmlFor="url-input" className="block text-sm font-medium text-gray-400 mb-1">
                Target URL
              </label>
              <input
                id="url-input"
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className="w-full bg-gray-800/50 border border-gray-700 rounded-xl py-2.5 px-4 text-white placeholder-gray-600 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-all outline-none"
                placeholder="https://meet.google.com/..."
              />
            </div>

            {error && (
              <p className="text-sm text-red-400">{error}</p>
            )}

            <div className="flex justify-end gap-3 mt-8">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-gray-400 hover:text-white transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={createMutation.isPending}
                className="px-6 py-2 bg-blue-600 hover:bg-blue-500 text-white font-medium rounded-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {createMutation.isPending ? "Creating..." : "Create Link"}
              </button>
            </div>
          </form>
        </div>
      </motion.div>
    </div>
  );
}

function App() {
  // Parse search query from URL on mount
  const [search, setSearch] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('q') || '';
  });
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const queryClient = useQueryClient();

  // Update URL when search changes
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (search) {
      params.set('q', search);
    } else {
      params.delete('q');
    }
    const newUrl = params.toString() ? `${window.location.pathname}?${params.toString()}` : window.location.pathname;
    window.history.replaceState({}, '', newUrl);
  }, [search]);

  // Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        document.querySelector<HTMLInputElement>("input[type='text']")?.focus();
      }
      if (e.key === "Escape") {
        setIsCreateOpen(false);
        setIsImportOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const { data: linksData } = useQuery({
    queryKey: ["links", search],
    queryFn: async () => {
      const res = await api.get<{ data: Link[]; pagination?: { total: number; page: number; totalPages: number } }>(`/links?search=${encodeURIComponent(search)}`);
      // Handle both old format (array) and new format (object with data)
      if (Array.isArray(res.data)) {
        return { data: res.data, pagination: undefined };
      }
      return res.data;
    },
  });

  const links = linksData?.data || [];

  const deleteMutation = useMutation({
    mutationFn: (id: number) => api.delete(`/links/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["links"] });
    },
  });

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-gray-100 font-sans selection:bg-blue-500/30">
      <Helmet>
        <title>{search ? `Search results for "${search}" - Open GoLinks` : 'Open GoLinks - Dashboard'}</title>
        <meta name="description" content={search ? `Search results for ${search} in Open GoLinks.` : 'Manage your internal shortlinks with Open GoLinks.'} />
      </Helmet>
      <main className="max-w-4xl mx-auto px-6 py-20">

        {/* Header */}
        <header className="text-center mb-12">
          <h1 className="text-5xl font-extrabold text-transparent bg-clip-text bg-gradient-to-b from-white to-gray-500 mb-4 tracking-tight">
            Open GoLinks
          </h1>
          <p className="text-gray-500 text-lg">
           Get there instantly
          </p>
        </header>

        {/* Search */}
        <Spotlight onSearch={setSearch} />

        {/* Actions */}
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-gray-400 text-sm font-medium uppercase tracking-wider">
            {links.length} Links Found
          </h2>
          <div className="flex items-center gap-3">
            <button
              onClick={async () => {
                try {
                  const response = await api.get('/links/export?format=csv', {
                    responseType: 'blob'
                  });
                  const url = window.URL.createObjectURL(new Blob([response.data]));
                  const link = document.createElement('a');
                  link.href = url;
                  link.setAttribute('download', `golinks-export-${new Date().toISOString().split('T')[0]}.csv`);
                  document.body.appendChild(link);
                  link.click();
                  link.remove();
                  window.URL.revokeObjectURL(url);
                } catch (error) {
                  console.error('Export failed:', error);
                }
              }}
              className="flex items-center gap-2 px-4 py-2 bg-gray-700/50 hover:bg-gray-700 text-gray-300 rounded-lg transition-colors text-sm font-medium border border-gray-600/50"
              title="Export as CSV"
            >
              <Download className="w-4 h-4" /> Export
            </button>
            <button
              onClick={() => setIsImportOpen(true)}
              className="flex items-center gap-2 px-4 py-2 bg-gray-700/50 hover:bg-gray-700 text-gray-300 rounded-lg transition-colors text-sm font-medium border border-gray-600/50"
              title="Import from CSV or JSON"
            >
              <Upload className="w-4 h-4" /> Import
            </button>
            <button
              onClick={() => setIsCreateOpen(true)}
              className="flex items-center gap-2 px-4 py-2 bg-blue-600/10 hover:bg-blue-600/20 text-blue-400 rounded-lg transition-colors text-sm font-medium border border-blue-500/20"
            >
              <Plus className="w-4 h-4" /> Create New
            </button>
          </div>
        </div>

        {/* List */}
        <section className="space-y-3" aria-label="Links List">
          <AnimatePresence>
            {links.map((link) => (
              <LinkCard
                key={link.id}
                link={link}
                onDelete={(id) => deleteMutation.mutate(id)}
              />
            ))}
          </AnimatePresence>
          {links.length === 0 && (
            <div className="text-center py-20 text-gray-600">
              <p>No links found. Create one to get started.</p>
            </div>
          )}
        </section>
      </main>

      <AnimatePresence>
        {isCreateOpen && <CreateModal onClose={() => setIsCreateOpen(false)} />}
        {isImportOpen && <ImportModal onClose={() => setIsImportOpen(false)} />}
      </AnimatePresence>
    </div >
  );
}

export default App;
