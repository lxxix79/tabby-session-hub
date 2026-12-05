const fs = require('fs')
const path = require('path')

const rootDir = path.resolve(__dirname, '..')
const envPath = path.join(rootDir, '.env')

function loadEnv(filePath) {
    const env = {}
    if (!fs.existsSync(filePath)) return env
    const content = fs.readFileSync(filePath, 'utf8')
    for (const rawLine of content.split(/\r?\n/)) {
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

const PLACEHOLDER_USER = 'your-github-username'
const isReset = process.argv.includes('--reset')

const env = loadEnv(envPath)
const githubUser = isReset ? PLACEHOLDER_USER : (env.GITHUB_USERNAME || process.env.GITHUB_USERNAME || '')
const author = isReset ? PLACEHOLDER_USER : (env.PLUGIN_AUTHOR || process.env.PLUGIN_AUTHOR || githubUser)

if (!isReset && (!githubUser || githubUser === PLACEHOLDER_USER)) {
    console.log('[sync-env] Please set GITHUB_USERNAME in .env (or environment) first.')
    process.exit(0)
}

const pkgPath = path.join(rootDir, 'package.json')
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'))
if (author) pkg.author = author
pkg.repository = {
    type: 'git',
    url: `git+https://github.com/${githubUser}/tabby-session-hub.git`,
}
pkg.bugs = {
    url: `https://github.com/${githubUser}/tabby-session-hub/issues`,
}
pkg.homepage = `https://github.com/${githubUser}/tabby-session-hub#readme`
fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8')

const readmePath = path.join(rootDir, 'README.md')
if (fs.existsSync(readmePath)) {
    let readme = fs.readFileSync(readmePath, 'utf8')
    readme = readme.replace(/https:\/\/github\.com\/[^/]+\/tabby-session-hub/g, `https://github.com/${githubUser}/tabby-session-hub`)
    fs.writeFileSync(readmePath, readme, 'utf8')
}

if (isReset) {
    console.log('[sync-env] Reset package.json and README.md to placeholder metadata.')
} else {
    console.log('[sync-env] Updated package.json and README.md from environment config.')
}
