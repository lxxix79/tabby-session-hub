import * as zlib from 'zlib'
import { ForwardedPortConfig, ImportedSession, LoginScriptConfig, normalizeGroupPath } from './types'

export type ImportSourceType = 'auto' | 'xshell' | 'mobaxterm' | 'securecrt'

export interface RawImportEntry {
    name: string
    relPath: string
    bytes: Uint8Array
}

interface XshellProxyConfig {
    name: string
    type: number
    host: string
    port: number
    jumpHost: string
}

function decodeBytes(bytes: Uint8Array): string {
    if (bytes.length >= 2) {
        if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes)
        if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes)
    }
    let nullCount = 0
    const sample = Math.min(bytes.length, 200)
    for (let i = 1; i < sample; i += 2) {
        if (bytes[i] === 0) nullCount++
    }
    if (sample > 20 && nullCount / (sample / 2) > 0.6) {
        return new TextDecoder('utf-16le').decode(bytes)
    }
    return new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, '')
}

function stripLeadingWrapperSegments(dirs: string[]): string[] {
    let clean = dirs.map(d => d.trim()).filter(Boolean)
    const sessionsIdx = clean.findIndex(d => d.toLowerCase() === 'sessions')
    if (sessionsIdx >= 0) {
        clean = clean.slice(sessionsIdx + 1)
    }
    while (clean.length > 0 && (clean[0].toLowerCase() === 'xshell' || clean[0].toLowerCase() === 'sessions')) {
        clean.shift()
    }
    return clean
}

function extractGroupFromRelativePath(relPath: string): string {
    if (!relPath) return ''
    const parts = relPath.replace(/\\/g, '/').split('/').filter(Boolean)
    if (parts.length <= 1) return ''
    const dirs = stripLeadingWrapperSegments(parts.slice(0, -1))
    return dirs.join(' / ')
}

function extractGroupFromArchivePath(entryPath: string): string {
    const parts = entryPath.replace(/\\/g, '/').split('/').filter(Boolean)
    if (parts.length <= 1) return ''
    const dirs = stripLeadingWrapperSegments(parts.slice(0, -1))
    return dirs.join(' / ')
}

function stripExtension(filename: string): string {
    return filename.replace(/\.[^.]+$/, '')
}

interface ZipArchiveEntry {
    path: string
    data: Uint8Array
}

function extractZipEntries(bytes: Uint8Array): { entries: ZipArchiveEntry[]; hasEncrypted: boolean } {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const entries: ZipArchiveEntry[] = []
    let hasEncrypted = false

    const minPos = Math.max(0, bytes.length - 65557)
    let eocdPos = -1
    for (let i = bytes.length - 22; i >= minPos; i--) {
        if (view.getUint32(i, true) === 0x06054b50) {
            eocdPos = i
            break
        }
    }
    if (eocdPos < 0) return { entries, hasEncrypted }

    const totalEntries = view.getUint16(eocdPos + 10, true)
    let cursor = view.getUint32(eocdPos + 16, true)

    for (let idx = 0; idx < totalEntries && cursor + 46 <= bytes.length; idx++) {
        if (view.getUint32(cursor, true) !== 0x02014b50) break

        const flags = view.getUint16(cursor + 8, true)
        const method = view.getUint16(cursor + 10, true)
        const compSize = view.getUint32(cursor + 20, true)
        const fnLen = view.getUint16(cursor + 28, true)
        const extraLen = view.getUint16(cursor + 30, true)
        const commentLen = view.getUint16(cursor + 32, true)
        const localOffset = view.getUint32(cursor + 42, true)

        const nameBytes = bytes.subarray(cursor + 46, cursor + 46 + fnLen)
        const entryPath = new TextDecoder('utf-8').decode(nameBytes)
        cursor += 46 + fnLen + extraLen + commentLen

        if (entryPath.endsWith('/')) continue
        if ((flags & 0x01) !== 0) {
            hasEncrypted = true
            continue
        }

        if (localOffset + 30 > bytes.length || view.getUint32(localOffset, true) !== 0x04034b50) {
            continue
        }
        const localFnLen = view.getUint16(localOffset + 26, true)
        const localExtraLen = view.getUint16(localOffset + 28, true)
        const dataStart = localOffset + 30 + localFnLen + localExtraLen
        if (dataStart + compSize > bytes.length) continue

        const compSlice = bytes.subarray(dataStart, dataStart + compSize)
        try {
            if (method === 0) {
                entries.push({ path: entryPath, data: compSlice })
            } else if (method === 8) {
                const raw = zlib.inflateRawSync(Buffer.from(compSlice), { maxOutputLength: 10 * 1024 * 1024 })
                entries.push({
                    path: entryPath,
                    data: new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength),
                })
            }
        } catch {}
    }

    return { entries, hasEncrypted }
}

function parseIniSections(text: string): Record<string, Record<string, string>> {
    const result: Record<string, Record<string, string>> = {}
    let current = ''
    for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.trim()
        if (!line || line.startsWith(';') || line.startsWith('#')) continue
        if (line.startsWith('[') && line.endsWith(']')) {
            current = line.slice(1, -1).trim()
            if (!result[current]) result[current] = {}
            continue
        }
        const eq = line.indexOf('=')
        if (eq > 0) {
            const k = line.slice(0, eq).trim()
            const v = line.slice(eq + 1).trim()
            if (!result[current]) result[current] = {}
            result[current][k] = v
        }
    }
    return result
}

function getIniSection(ini: Record<string, Record<string, string>>, sectionName: string): Record<string, string> {
    if (ini[sectionName]) return ini[sectionName]
    const target = sectionName.toLowerCase()
    for (const [k, v] of Object.entries(ini)) {
        if (k.toLowerCase() === target) return v
    }
    return {}
}

function getIniValue(section: Record<string, string>, key: string): string {
    if (key in section) return section[key]
    const target = key.toLowerCase()
    for (const [k, v] of Object.entries(section)) {
        if (k.toLowerCase() === target) return v
    }
    return ''
}

function isXshellProxyPath(filePath: string): boolean {
    const normalized = (filePath || '').replace(/\\/g, '/')
    return /(^|\/)(common\/)?proxy\/.+\.ini$/i.test(normalized)
}

function normalizeProxyKey(raw: string): string {
    return (raw || '')
        .replace(/\\/g, '/')
        .replace(/^\/+|\/+$/g, '')
        .replace(/\.ini$/i, '')
        .trim()
        .toLowerCase()
}

function parseXshellProxyIni(text: string, filename: string): XshellProxyConfig | null {
    // Reject SecureCRT ini format (S:"..."= / D:"..."=)
    if (/^[SDZ]:"[^"]+"/m.test(text)) return null

    const ini = parseIniSections(text)
    let sec = getIniSection(ini, 'SECTION')
    if (Object.keys(sec).length === 0) {
        const firstSection = Object.values(ini).find(v => Object.keys(v).length > 0)
        if (!firstSection) return null
        sec = firstSection
    }

    const rawType = getIniValue(sec, 'TYPE').trim()
    const rawHost = getIniValue(sec, 'HOST').trim()
    const rawPort = getIniValue(sec, 'PORT').trim()
    const rawJumpHost = getIniValue(sec, 'JUMPHOST').trim()

    if (!rawType && !rawHost && !rawPort && !rawJumpHost) return null

    const parsedType = parseInt(rawType, 10)
    const parsedPort = parseInt(rawPort, 10)

    return {
        name: stripExtension(filename),
        type: Number.isFinite(parsedType) ? parsedType : -1,
        host: rawHost,
        port: Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 0,
        jumpHost: rawJumpHost,
    }
}

function registerProxyConfig(
    proxyMap: Map<string, XshellProxyConfig>,
    relPath: string,
    filename: string,
    cfg: XshellProxyConfig,
): void {
    const baseKey = normalizeProxyKey(filename)
    if (baseKey && !proxyMap.has(baseKey)) {
        proxyMap.set(baseKey, cfg)
    }

    const normalized = (relPath || '').replace(/\\/g, '/')
    const match = normalized.match(/(?:^|\/)(?:common\/)?proxy\/(.+)$/i)
    if (match && match[1]) {
        const subKey = normalizeProxyKey(match[1])
        if (subKey) proxyMap.set(subKey, cfg)
    }
}

function lookupProxyConfig(
    proxyMap: Map<string, XshellProxyConfig> | undefined,
    rawProxyName: string,
): XshellProxyConfig | undefined {
    if (!proxyMap || proxyMap.size === 0 || !rawProxyName) return undefined
    const directKey = normalizeProxyKey(rawProxyName)
    if (directKey && proxyMap.has(directKey)) {
        return proxyMap.get(directKey)
    }
    const baseName = rawProxyName.replace(/\\/g, '/').split('/').pop() || ''
    const baseKey = normalizeProxyKey(baseName)
    if (baseKey && proxyMap.has(baseKey)) {
        return proxyMap.get(baseKey)
    }
    return undefined
}

function parseXshellFile(
    text: string,
    filename: string,
    groupName: string,
    proxyMap?: Map<string, XshellProxyConfig>,
): ImportedSession | null {
    const ini = parseIniSections(text)
    const conn = getIniSection(ini, 'CONNECTION')
    const auth = getIniSection(ini, 'CONNECTION:AUTHENTICATION')
    const ssh = getIniSection(ini, 'CONNECTION:SSH')
    const tunnel = getIniSection(ini, 'CONNECTION:SSH:TUNNELING')
    const proxySec = getIniSection(ini, 'CONNECTION:PROXY')

    const protocol = (getIniValue(conn, 'Protocol') || 'SSH').toUpperCase()
    if (protocol && !protocol.includes('SSH')) return null
    const host = getIniValue(conn, 'Host').trim()
    if (!host) return null

    const port = parseInt(getIniValue(conn, 'Port') || '22', 10) || 22
    const user = getIniValue(auth, 'UserName').trim()

    // 1. Parse port forwarding rules: Xshell 5/6/7/8 [CONNECTION:SSH] FwdReq_<idx>_<field>
    const forwardedPorts: ForwardedPortConfig[] = []
    const fwdMap = new Map<number, Record<string, string>>()

    for (const [k, v] of Object.entries(ssh)) {
        const m = k.match(/^FwdReq_(\d+)_([A-Za-z0-9]+)$/i)
        if (!m) continue
        const idx = parseInt(m[1], 10)
        const field = m[2].toLowerCase()
        let bucket = fwdMap.get(idx)
        if (!bucket) {
            bucket = {}
            fwdMap.set(idx, bucket)
        }
        bucket[field] = v
    }

    const sortedFwdIndices = Array.from(fwdMap.keys()).sort((a, b) => a - b)
    for (const idx of sortedFwdIndices) {
        const item = fwdMap.get(idx)!
        const listenPort = parseInt(item['port'] || '0', 10) || 0
        if (listenPort <= 0) continue

        const incoming = (item['incoming'] || '0').trim()
        const type: 'Local' | 'Remote' | 'Dynamic' =
            incoming === '1' ? 'Remote' : incoming === '2' ? 'Dynamic' : 'Local'

        const rawSource = (item['source'] || '').trim()
        const listenHost = rawSource && rawSource.toLowerCase() !== 'localhost'
            ? rawSource
            : '127.0.0.1'

        forwardedPorts.push({
            type,
            host: listenHost,
            port: listenPort,
            targetAddress: type === 'Dynamic' ? '' : ((item['host'] || '').trim() || '127.0.0.1'),
            targetPort: type === 'Dynamic' ? 0 : (parseInt(item['hostport'] || '0', 10) || 0),
            description: (item['description'] || '').trim(),
        })
    }

    // Legacy fallback: [CONNECTION:SSH:TUNNELING]
    if (forwardedPorts.length === 0) {
        const count = parseInt(getIniValue(tunnel, 'Count') || '0', 10) || 0
        for (let i = 0; i < count; i++) {
            const raw = tunnel[`Forwarding${i}`] || tunnel[`Forward${i}`] || ''
            if (!raw) continue
            const cols = raw.split(',')
            if (cols.length >= 5) {
                const typeCode = cols[0].trim()
                const type: 'Local' | 'Remote' | 'Dynamic' =
                    typeCode === '1' ? 'Remote' : typeCode === '2' ? 'Dynamic' : 'Local'
                const listenPort = parseInt(cols[2], 10) || 0
                if (listenPort <= 0) continue
                forwardedPorts.push({
                    type,
                    host: cols[1]?.trim() || '127.0.0.1',
                    port: listenPort,
                    targetAddress: type === 'Dynamic' ? '' : (cols[3]?.trim() || '127.0.0.1'),
                    targetPort: type === 'Dynamic' ? 0 : (parseInt(cols[4], 10) || 0),
                    description: cols[5]?.trim() || '',
                })
            }
        }
    }

    // 2. Parse login scripts: [CONNECTION:AUTHENTICATION] UseExpectSend / ExpectSend_*
    const scripts: LoginScriptConfig[] = []
    const useExpectSend = getIniValue(auth, 'UseExpectSend').trim()
    if (useExpectSend !== '0') {
        const declaredCount = parseInt(getIniValue(auth, 'ExpectSend_Count'), 10)
        const scriptMap = new Map<number, { expect?: string; send?: string }>()

        for (const [k, v] of Object.entries(auth)) {
            const m = k.match(/^ExpectSend_(Expect|Send)_(\d+)$/i)
            if (!m) continue
            const field = m[1].toLowerCase() as 'expect' | 'send'
            const idx = parseInt(m[2], 10)
            let bucket = scriptMap.get(idx)
            if (!bucket) {
                bucket = {}
                scriptMap.set(idx, bucket)
            }
            bucket[field] = v
        }

        const shouldImportScripts = useExpectSend === '1'
            || (useExpectSend === '' && (declaredCount > 0 || scriptMap.size > 0))

        if (shouldImportScripts) {
            const indices = Number.isFinite(declaredCount) && declaredCount > 0
                ? Array.from({ length: declaredCount }, (_, i) => i)
                : Array.from(scriptMap.keys()).sort((a, b) => a - b)

            for (const idx of indices) {
                const rule = scriptMap.get(idx)
                if (!rule) continue
                const expect = rule.expect ?? ''
                const send = rule.send ?? ''
                if (!expect && !send) continue
                scripts.push({
                    expect,
                    send,
                    isRegex: false,
                    optional: false,
                })
            }
        }
    }

    // 3. Resolve Proxy reference from [CONNECTION:PROXY] -> Common/Proxy/<name>.ini
    let socksProxyHost: string | undefined
    let socksProxyPort: number | undefined
    let jumpHostName: string | undefined

    const rawProxyName = getIniValue(proxySec, 'Proxy').trim()
    if (rawProxyName) {
        const proxyDef = lookupProxyConfig(proxyMap, rawProxyName)
        if (proxyDef) {
            if (proxyDef.jumpHost) {
                jumpHostName = proxyDef.jumpHost
                    .replace(/\\/g, '/')
                    .replace(/\.xsh$/i, '')
                    .trim()
            } else if ((proxyDef.type === 1 || proxyDef.type === 2) && proxyDef.host) {
                // Xshell Proxy TYPE: 0=HTTP, 1=SOCKS4, 2=SOCKS5
                socksProxyHost = proxyDef.host.toLowerCase() === 'localhost'
                    ? '127.0.0.1'
                    : proxyDef.host
                if (proxyDef.port >= 1 && proxyDef.port <= 65535) {
                    socksProxyPort = proxyDef.port
                }
            }
        }
    }

    return {
        selected: true,
        source: 'xshell',
        name: stripExtension(filename),
        groupName,
        host,
        port,
        user,
        socksProxyHost,
        socksProxyPort,
        jumpHostName,
        forwardedPorts,
        scripts,
    }
}

function parseXshellArchive(
    bytes: Uint8Array,
    fallbackProxyMap?: Map<string, XshellProxyConfig>,
): ImportedSession[] {
    const { entries } = extractZipEntries(bytes)
    const proxyMap = new Map<string, XshellProxyConfig>(fallbackProxyMap || [])

    // First pass: load Common/Proxy/*.ini inside the .xts archive
    for (const entry of entries) {
        if (!isXshellProxyPath(entry.path)) continue
        const baseName = entry.path.replace(/\\/g, '/').split('/').pop() || ''
        if (!baseName) continue
        const text = decodeBytes(entry.data)
        const cfg = parseXshellProxyIni(text, baseName)
        if (cfg) registerProxyConfig(proxyMap, entry.path, baseName, cfg)
    }

    const sessions: ImportedSession[] = []
    for (const entry of entries) {
        if (!entry.path.toLowerCase().endsWith('.xsh')) continue
        const baseName = entry.path.replace(/\\/g, '/').split('/').pop() || 'session.xsh'
        const groupName = extractGroupFromArchivePath(entry.path)
        const text = decodeBytes(entry.data)
        const parsed = parseXshellFile(text, baseName, groupName, proxyMap)
        if (parsed) sessions.push(parsed)
    }
    return sessions
}

function parseMobaXtermFile(text: string): ImportedSession[] {
    const sessions: ImportedSession[] = []
    const ini = parseIniSections(text)

    for (const [sectionName, entries] of Object.entries(ini)) {
        if (!sectionName.toLowerCase().startsWith('bookmarks')) continue
        const rawGroup = normalizeGroupPath(entries['SubRep'] || '')

        for (const [key, val] of Object.entries(entries)) {
            if (key === 'SubRep' || key === 'ImgNum') continue
            const match = val.match(/^#\d+#([^#]+)/)
            if (!match) continue
            const fields = match[1].split('%')
            if (fields[0] !== '0') continue

            const host = (fields[1] || '').trim()
            if (!host) continue
            const port = parseInt(fields[2] || '22', 10) || 22
            const user = (fields[3] || '').trim()
            const rawKey = (fields[14] || '').trim()
            const privateKey = rawKey && !rawKey.includes('_ProfileDir_') ? rawKey : undefined

            sessions.push({
                selected: true,
                source: 'mobaxterm',
                name: key,
                groupName: rawGroup,
                host,
                port,
                user,
                privateKey,
                forwardedPorts: [],
                scripts: [],
            })
        }
    }
    return sessions
}

function parseSecureCrtIni(text: string, filename: string, relPath: string): ImportedSession | null {
    const lowerName = filename.toLowerCase()
    if (lowerName === '__folderdata__.ini' || lowerName === 'default.ini') return null

    const strVal = (key: string): string => {
        const re = new RegExp(`^S:"${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"=(.*)$`, 'm')
        const m = text.match(re)
        return m ? m[1].trim() : ''
    }

    const dwordVal = (key: string): number | null => {
        const re = new RegExp(`^D:"${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"=([0-9a-fA-F]+)$`, 'm')
        const m = text.match(re)
        return m ? parseInt(m[1], 16) : null
    }

    const protocol = strVal('Protocol Name').toUpperCase()
    if (protocol && !protocol.includes('SSH')) return null

    const host = strVal('Hostname')
    if (!host) return null

    const port = dwordVal('[SSH2] Port') || dwordVal('[SSH1] Port') || 22
    const user = strVal('Username')
    const identity = strVal('Identity Filename V2') || strVal('Identity Filename')

    const forwardedPorts: ForwardedPortConfig[] = []
    const pfBlock = text.match(/Z:"Port Forward Table V2"=\d+\r?\n((?:\s+.+\r?\n?)*)/)
    if (pfBlock && pfBlock[1]) {
        for (const line of pfBlock[1].split(/\r?\n/)) {
            const trimmed = line.trim()
            if (!trimmed) continue
            const parts = trimmed.split(':')
            if (parts.length >= 5) {
                const localPort = parseInt(parts[2], 10)
                const remotePort = parseInt(parts[4], 10)
                if (localPort > 0) {
                    forwardedPorts.push({
                        type: remotePort > 0 ? 'Local' : 'Dynamic',
                        host: parts[1] || '127.0.0.1',
                        port: localPort,
                        targetAddress: remotePort > 0 ? (parts[3] || '127.0.0.1') : '',
                        targetPort: remotePort > 0 ? remotePort : 0,
                        description: parts[0] || '',
                    })
                }
            }
        }
    }

    return {
        selected: true,
        source: 'securecrt',
        name: stripExtension(filename),
        groupName: extractGroupFromRelativePath(relPath),
        host,
        port,
        user,
        privateKey: identity || undefined,
        forwardedPorts,
        scripts: [],
    }
}

function parseSecureCrtXml(text: string): ImportedSession[] {
    const sessions: ImportedSession[] = []
    const parser = new DOMParser()
    const doc = parser.parseFromString(text, 'text/xml')
    const rootKeys = Array.from(doc.querySelectorAll('key'))
    const sessionsRoot = rootKeys.find(el => el.getAttribute('name') === 'Sessions')
    if (!sessionsRoot) return sessions

    const walk = (node: Element, pathStack: string[]) => {
        for (const child of Array.from(node.children)) {
            if (child.tagName.toLowerCase() !== 'key') continue
            const keyName = child.getAttribute('name') || ''
            if (!keyName || keyName === 'Default') continue

            const getStr = (n: string) => {
                const el = Array.from(child.children).find(
                    c => c.tagName.toLowerCase() === 'string' && c.getAttribute('name') === n,
                )
                return el?.textContent?.trim() || ''
            }
            const getDword = (n: string) => {
                const el = Array.from(child.children).find(
                    c => c.tagName.toLowerCase() === 'dword' && c.getAttribute('name') === n,
                )
                if (!el?.textContent) return null
                const raw = el.textContent.trim()
                return raw.startsWith('0x') ? parseInt(raw, 16) : parseInt(raw, 10)
            }

            const host = getStr('Hostname')
            const protocol = getStr('Protocol Name').toUpperCase()
            if (host && (!protocol || protocol.includes('SSH'))) {
                sessions.push({
                    selected: true,
                    source: 'securecrt',
                    name: keyName,
                    groupName: pathStack.join(' / '),
                    host,
                    port: getDword('[SSH2] Port') || getDword('[SSH1] Port') || 22,
                    user: getStr('Username'),
                    privateKey: getStr('Identity Filename V2') || getStr('Identity Filename') || undefined,
                    forwardedPorts: [],
                    scripts: [],
                })
            } else {
                walk(child, [...pathStack, keyName])
            }
        }
    }

    walk(sessionsRoot, [])
    return sessions
}

function buildFallbackRelPaths(files: File[]): string[] {
    const rawPaths = files.map(f => ((f as any).path || '').replace(/\\/g, '/'))
    if (rawPaths.some(p => !p)) return files.map(() => '')

    const dirPartsList = rawPaths.map(p => p.split('/').slice(0, -1).filter(Boolean))
    if (!dirPartsList.length) return files.map(() => '')

    let commonLen = dirPartsList[0].length
    for (let i = 1; i < dirPartsList.length; i++) {
        let j = 0
        while (j < commonLen && j < dirPartsList[i].length && dirPartsList[0][j] === dirPartsList[i][j]) {
            j++
        }
        commonLen = j
    }

    const sliceFrom = Math.max(0, commonLen - 1)
    return rawPaths.map(p => {
        const parts = p.split('/').filter(Boolean)
        return parts.slice(sliceFrom).join('/')
    })
}

export function parseImportedEntries(
    entries: RawImportEntry[],
    source: ImportSourceType = 'auto',
): ImportedSession[] {
    const results: ImportedSession[] = []
    const xshellProxyMap = new Map<string, XshellProxyConfig>()
    const consumedProxyEntries = new Set<RawImportEntry>()

    // First pass: collect Xshell Common/Proxy/*.ini definitions before parsing .xsh files
    if (source === 'auto' || source === 'xshell') {
        const hasXshellFiles = source === 'xshell'
            || entries.some(e => e.name.toLowerCase().endsWith('.xsh') || e.name.toLowerCase().endsWith('.xts'))

        for (const entry of entries) {
            const lower = entry.name.toLowerCase()
            if (!lower.endsWith('.ini')) continue
            const inProxyDir = isXshellProxyPath(entry.relPath)
            if (!inProxyDir && !hasXshellFiles) continue

            const text = decodeBytes(entry.bytes)
            const cfg = parseXshellProxyIni(text, entry.name)
            if (cfg) {
                registerProxyConfig(xshellProxyMap, entry.relPath, entry.name, cfg)
                consumedProxyEntries.add(entry)
            }
        }
    }

    for (const entry of entries) {
        if (consumedProxyEntries.has(entry)) continue

        const lower = entry.name.toLowerCase()
        const relPath = entry.relPath || ''

        if (source === 'xshell' || (source === 'auto' && (lower.endsWith('.xts') || lower.endsWith('.xsh')))) {
            if (lower.endsWith('.xts')) {
                results.push(...parseXshellArchive(entry.bytes, xshellProxyMap))
            } else if (lower.endsWith('.xsh')) {
                const text = decodeBytes(entry.bytes)
                const parsed = parseXshellFile(text, entry.name, extractGroupFromRelativePath(relPath), xshellProxyMap)
                if (parsed) results.push(parsed)
            }
        } else if (source === 'mobaxterm' || (source === 'auto' && lower.endsWith('.mxtsessions'))) {
            const text = decodeBytes(entry.bytes)
            results.push(...parseMobaXtermFile(text))
        } else if (source === 'securecrt' || (source === 'auto' && (lower.endsWith('.ini') || lower.endsWith('.xml')))) {
            if (lower.endsWith('.xml')) {
                const text = decodeBytes(entry.bytes)
                results.push(...parseSecureCrtXml(text))
            } else if (lower.endsWith('.ini')) {
                const text = decodeBytes(entry.bytes)
                const parsed = parseSecureCrtIni(text, entry.name, relPath)
                if (parsed) results.push(parsed)
            }
        }
    }

    return results
}

export async function parseImportedFiles(
    files: File[],
    source: ImportSourceType = 'auto',
    fromDirectory = false,
    extraEntries: RawImportEntry[] = [],
): Promise<ImportedSession[]> {
    const fallbackRels = fromDirectory ? buildFallbackRelPaths(files) : files.map(() => '')
    const entries: RawImportEntry[] = []

    for (let i = 0; i < files.length; i++) {
        const file = files[i]
        const relPath = (file as any).webkitRelativePath || fallbackRels[i] || ''
        const bytes = new Uint8Array(await file.arrayBuffer())
        entries.push({ name: file.name, relPath, bytes })
    }

    if (extraEntries.length > 0) {
        entries.push(...extraEntries)
    }

    return parseImportedEntries(entries, source)
}
