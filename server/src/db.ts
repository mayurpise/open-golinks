import { DataSource } from "typeorm";
import { Link } from "./entities/Link";
import dotenv from "dotenv";

dotenv.config();

export const AppDataSource = new DataSource({
    type: "mysql",
    host: process.env.MYSQL_HOST || "localhost",
    port: parseInt(process.env.MYSQL_PORT || "3306", 10),
    username: process.env.MYSQL_USER || "golinksuser",
    password: process.env.MYSQL_PASSWORD || "golinkpassword",
    database: process.env.MYSQL_DATABASE || "golinks",
    synchronize: process.env.NODE_ENV !== 'production',
    logging: process.env.NODE_ENV === 'development',
    entities: [Link],
    subscribers: [],
    migrations: [],
});

// Validate required environment variables
function validateEnvVars() {
    const required = ['MYSQL_USER', 'MYSQL_PASSWORD', 'MYSQL_DATABASE'];
    const missing = required.filter(key => !process.env[key]);
    
    if (missing.length > 0) {
        throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
    }
}

export const initializeDatabase = async () => {
    try {
        validateEnvVars();
        await AppDataSource.initialize();
        console.log("Data Source has been initialized!");
    } catch (err) {
        console.error("Error during Data Source initialization", err);
        process.exit(1);
    }
};
