const fs = require('fs')
const os = require('os')
const path = require('path')

const rootDir = path.resolve(__dirname, '..')
const envPath = path.join(rootDir, '.env')

function loadEnv(filePath) {
    const env = {}
    if (!fs.existsSync(filePath)) return env
    for (const rawLine of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
        const line = rawLine.trim()
        if (!line || line.startsWith('#')) continue
        const eq = line.indexOf('=')
        if (eq <= 0) continue
        const key = line.slice(0, eq).trim()
        let val = line.slice(eq + 1).trim()
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
            val = val.slice(1, -1)
        }
        env[key] = val
    }
    return env
}

function getDefaultPluginDir() {
    const platform = process.platform
    if (platform === 'win32') {
        const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming')
        return path.join(appData, 'tabby', 'plugins', 'node_modules', 'tabby-session-hub')
    }
    if (platform === 'darwin') {
        return path.join(os.homedir(), 'Library', 'Application Support', 'tabby', 'plugins', 'node_modules', 'tabby-session-hub')
    }
    return path.join(os.homedir(), '.config', 'tabby', 'plugins', 'node_modules', 'tabby-session-hub')
}

const env = loadEnv(envPath)
const targetDir = env.TABBY_PLUGIN_DIR || getDefaultPluginDir()
const targetDistDir = path.join(targetDir, 'dist')

fs.mkdirSync(targetDistDir, { recursive: true })
fs.copyFileSync(path.join(rootDir, 'package.json'), path.join(targetDir, 'package.json'))
fs.copyFileSync(path.join(rootDir, 'dist', 'index.js'), path.join(targetDistDir, 'index.js'))

console.log(`[deploy] Copied package.json and dist/index.js to: ${targetDir}`)
console.log('[deploy] Restart Tabby to load the updated plugin.')
