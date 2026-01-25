import express from 'express';
import { AppDataSource } from './db';
import { Link } from './entities/Link';

const router = express.Router();

const linkRepository = AppDataSource.getRepository(Link);

// Validation helpers
function validateKeyword(keyword: string): { valid: boolean; error?: string } {
    if (!keyword || keyword.trim().length === 0) {
        return { valid: false, error: "Keyword is required" };
    }
    
    const trimmed = keyword.trim();
    const maxLength = 100;
    if (trimmed.length > maxLength) {
        return { valid: false, error: `Keyword must be ${maxLength} characters or less` };
    }
    
    // Allow alphanumeric, hyphens, underscores, and forward slashes
    const validPattern = /^[a-zA-Z0-9\-_\/]+$/;
    if (!validPattern.test(trimmed)) {
        return { valid: false, error: "Keyword can only contain letters, numbers, hyphens, underscores, and forward slashes" };
    }
    
    // Reserved words
    const reserved = ['api', 'admin', 'health', 'export', 'import'];
    if (reserved.includes(trimmed.toLowerCase())) {
        return { valid: false, error: `"${trimmed}" is a reserved keyword` };
    }
    
    return { valid: true };
}

function validateUrl(url: string): { valid: boolean; error?: string } {
    if (!url || url.trim().length === 0) {
        return { valid: false, error: "URL is required" };
    }
    
    try {
        const parsed = new URL(url);
        // Only allow http and https protocols
        if (!['http:', 'https:'].includes(parsed.protocol)) {
            return { valid: false, error: "URL must use http or https protocol" };
        }
        return { valid: true };
    } catch {
        return { valid: false, error: "Invalid URL format" };
    }
}

// Standardized error response helper
function sendError(res: express.Response, status: number, message: string, code?: string) {
    res.status(status).json({ error: message, code });
}

// GET /api/links - List all links (Searchable with pagination)
router.get('/links', async (req, res) => {
    try {
        const search = req.query.search as string;
        const page = parseInt(req.query.page as string || '1', 10);
        const limit = Math.min(parseInt(req.query.limit as string || '50', 10), 100); // Max 100 per page
        const offset = (page - 1) * limit;

        const query = linkRepository.createQueryBuilder("link");

        if (search) {
            query.where("link.keyword LIKE :search OR link.url LIKE :search", { search: `%${search}%` });
        }

        query.orderBy("link.hits", "DESC");
        query.take(limit).skip(offset);

        const [links, total] = await query.getManyAndCount();
        
        res.json({
            data: links,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit)
            }
        });
    } catch (error) {
        console.error('Error fetching links:', error);
        sendError(res, 500, "Failed to fetch links", "FETCH_ERROR");
    }
});

// POST /api/links - Create a new link
router.post('/links', async (req, res) => {
    const { keyword, url } = req.body;

    // Validate keyword
    const keywordValidation = validateKeyword(keyword);
    if (!keywordValidation.valid) {
        return sendError(res, 400, keywordValidation.error!, "INVALID_KEYWORD");
    }

    // Validate URL
    const urlValidation = validateUrl(url);
    if (!urlValidation.valid) {
        return sendError(res, 400, urlValidation.error!, "INVALID_URL");
    }

    try {
        // Use database unique constraint to handle race conditions
        const link = new Link();
        link.keyword = keyword.trim();
        link.url = url.trim();

        await linkRepository.save(link);
        res.status(201).json(link);
    } catch (error: any) {
        // Check if it's a duplicate key error
        if (error.code === 'ER_DUP_ENTRY' || error.message?.includes('Duplicate entry')) {
            return sendError(res, 409, "Keyword already exists", "DUPLICATE_KEYWORD");
        }
        console.error('Error creating link:', error);
        sendError(res, 500, "Failed to create link", "CREATE_ERROR");
    }
});

// DELETE /api/links/:id - Delete a link
router.delete('/links/:id', async (req, res) => {
    try {
        const id = parseInt(req.params.id, 10);
        if (isNaN(id) || id <= 0) {
            return sendError(res, 400, "Invalid ID format", "INVALID_ID");
        }

        const result = await linkRepository.delete(id);
        if (result.affected === 0) {
            return sendError(res, 404, "Link not found", "NOT_FOUND");
        }
        res.json({ message: "Deleted successfully" });
    } catch (error) {
        console.error('Error deleting link:', error);
        sendError(res, 500, "Failed to delete link", "DELETE_ERROR");
    }
});

// GET /api/links/export - Export all links as CSV or JSON
router.get('/links/export', async (req, res) => {
    const format = (req.query.format as string) || 'csv';
    
    try {
        const links = await linkRepository.find({
            order: { hits: 'DESC' }
        });

        if (format === 'json') {
            res.setHeader('Content-Type', 'application/json');
            res.setHeader('Content-Disposition', `attachment; filename="golinks-export-${new Date().toISOString().split('T')[0]}.json"`);
            res.json(links);
        } else {
            // CSV format
            const headers = ['id', 'keyword', 'url', 'hits', 'createdAt', 'updatedAt'];
            const csvRows = [
                headers.join(','),
                ...links.map(link => [
                    link.id,
                    `"${link.keyword.replace(/"/g, '""')}"`,
                    `"${link.url.replace(/"/g, '""')}"`,
                    link.hits,
                    link.createdAt.toISOString(),
                    link.updatedAt.toISOString()
                ].join(','))
            ];

            res.setHeader('Content-Type', 'text/csv');
            res.setHeader('Content-Disposition', `attachment; filename="golinks-export-${new Date().toISOString().split('T')[0]}.csv"`);
            res.send(csvRows.join('\n'));
        }
    } catch (error) {
        console.error('Error exporting links:', error);
        sendError(res, 500, "Failed to export links", "EXPORT_ERROR");
    }
});

// Helper function to parse CSV
function parseCSV(csvText: string): any[] {
    const lines = csvText.trim().split('\n').filter(line => line.trim().length > 0);
    if (lines.length < 2) {
        console.error('CSV parse error: File has less than 2 lines (header + data)');
        return [];
    }
    
    // Parse header row (headers are not quoted in our export format)
    const headers = lines[0].split(',').map(h => h.trim());
    
    const rows: any[] = [];
    
    for (let i = 1; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue; // Skip empty lines
        
        const values: string[] = [];
        let current = '';
        let inQuotes = false;
        
        // Parse CSV row handling quoted values
        for (let j = 0; j < line.length; j++) {
            const char = line[j];
            if (char === '"') {
                if (inQuotes && line[j + 1] === '"') {
                    // Escaped quote inside quoted field
                    current += '"';
                    j++;
                } else {
                    // Toggle quote state
                    inQuotes = !inQuotes;
                }
            } else if (char === ',' && !inQuotes) {
                // Field separator outside quotes
                values.push(current);
                current = '';
            } else {
                current += char;
            }
        }
        // Push the last field
        values.push(current);
        
        // Skip rows that don't have enough values (malformed)
        if (values.length < headers.length) {
            console.warn(`Skipping malformed CSV row ${i + 1}: expected ${headers.length} columns, got ${values.length}`);
            continue;
        }
        
        const row: any = {};
        headers.forEach((header, idx) => {
            let value = values[idx] || '';
            // Remove surrounding quotes if present and unescape double quotes
            if (value.startsWith('"') && value.endsWith('"')) {
                value = value.slice(1, -1).replace(/""/g, '"');
            }
            row[header] = value;
        });
        rows.push(row);
    }
    
    return rows;
}

// POST /api/links/import - Import links from CSV or JSON
router.post('/links/import', async (req, res) => {
    try {
        console.log('Import endpoint hit');
        console.log('Request body keys:', Object.keys(req.body || {}));
        console.log('Content-Type:', req.headers['content-type']);
        
        const { content, format } = req.body;
        
        if (!content) {
            console.error('Import failed: No content in request body');
            return sendError(res, 400, "File content is required", "MISSING_CONTENT");
        }
        
        if (typeof content !== 'string') {
            console.error('Import failed: Content is not a string, type:', typeof content);
            return sendError(res, 400, "File content must be a string", "INVALID_CONTENT_TYPE");
        }
        
        console.log(`Import request received: format=${format}, content length=${content.length}`);
        let links: any[];
        
        if (format === 'json' || (!format && content.trim().startsWith('['))) {
            // JSON format
            try {
                links = typeof content === 'string' ? JSON.parse(content) : content;
            } catch (e: any) {
                console.error('JSON parse error:', e);
                return sendError(res, 400, `Invalid JSON format: ${e.message}`, "INVALID_JSON");
            }
        } else {
            // CSV format
            try {
                links = parseCSV(content);
                if (links.length === 0) {
                    return sendError(res, 400, "CSV file appears to be empty or invalid. Ensure it has a header row and at least one data row.", "INVALID_CSV");
                }
            } catch (parseError: any) {
                console.error('CSV parse error:', parseError);
                return sendError(res, 400, `Failed to parse CSV: ${parseError.message}`, "CSV_PARSE_ERROR");
            }
        }
        
        if (!Array.isArray(links) || links.length === 0) {
            return sendError(res, 400, "No valid links found in file", "NO_LINKS");
        }
        
        console.log(`Importing ${links.length} links from ${format || 'CSV'} file`);
        
        const results = {
            success: 0,
            failed: 0,
            skipped: 0,
            errors: [] as string[]
        };
        
        for (const linkData of links) {
            try {
                // Validate required fields
                if (!linkData.keyword || !linkData.url) {
                    results.failed++;
                    results.errors.push(`Row missing keyword or url: ${JSON.stringify(linkData)}`);
                    continue;
                }
                
                // Validate keyword format
                const keywordValidation = validateKeyword(linkData.keyword);
                if (!keywordValidation.valid) {
                    results.failed++;
                    results.errors.push(`Invalid keyword "${linkData.keyword}": ${keywordValidation.error}`);
                    continue;
                }
                
                // Validate URL
                const urlValidation = validateUrl(linkData.url);
                if (!urlValidation.valid) {
                    results.failed++;
                    results.errors.push(`Invalid URL "${linkData.url}": ${urlValidation.error}`);
                    continue;
                }
                
                // Create new link - let database handle duplicates via unique constraint
                const link = new Link();
                link.keyword = linkData.keyword.trim();
                link.url = linkData.url.trim();
                
                // Parse hits (ignore id field from CSV as it's auto-generated)
                const hits = parseInt(String(linkData.hits || '0'), 10);
                link.hits = isNaN(hits) ? 0 : hits;
                
                // Optionally preserve timestamps if provided and valid
                if (linkData.createdAt) {
                    const createdAt = new Date(linkData.createdAt);
                    if (!isNaN(createdAt.getTime())) {
                        link.createdAt = createdAt;
                    }
                }
                if (linkData.updatedAt) {
                    const updatedAt = new Date(linkData.updatedAt);
                    if (!isNaN(updatedAt.getTime())) {
                        link.updatedAt = updatedAt;
                    }
                }
                
                await linkRepository.save(link);
                results.success++;
            } catch (error: any) {
                // Check if it's a duplicate key error
                if (error.code === 'ER_DUP_ENTRY' || error.message?.includes('Duplicate entry') || error.message?.includes('UNIQUE constraint')) {
                    results.skipped++;
                    results.errors.push(`Skipped duplicate keyword: ${linkData.keyword || 'unknown'}`);
                } else {
                    results.failed++;
                    const errorMsg = error.message || String(error);
                    results.errors.push(`Error importing ${linkData.keyword || 'unknown'}: ${errorMsg}`);
                    console.error(`Import error for keyword "${linkData.keyword}":`, error);
                }
            }
        }
        
        res.json({
            message: `Import completed: ${results.success} created, ${results.skipped} skipped, ${results.failed} failed`,
            ...results
        });
    } catch (error: any) {
        console.error('Error importing links:', error);
        console.error('Error stack:', error.stack);
        const errorMessage = error.message || String(error);
        sendError(res, 500, `Failed to import links: ${errorMessage}`, "IMPORT_ERROR");
    }
});

export default router;
