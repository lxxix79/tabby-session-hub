import * as zlib from 'zlib'
import { ForwardedPortConfig, ImportedSession, normalizeGroupPath } from './types'

export type ImportSourceType = 'auto' | 'xshell' | 'mobaxterm' | 'securecrt'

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
    if (parts.length <= 2) return ''
    const dirs = stripLeadingWrapperSegments(parts.slice(1, -1))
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

function parseXshellFile(text: string, filename: string, groupName: string): ImportedSession | null {
    const ini = parseIniSections(text)
    const conn = ini['CONNECTION'] || {}
    const auth = ini['CONNECTION:AUTHENTICATION'] || {}
    const tunnel = ini['CONNECTION:SSH:TUNNELING'] || {}

    const protocol = (conn['Protocol'] || 'SSH').toUpperCase()
    if (protocol && !protocol.includes('SSH')) return null
    const host = (conn['Host'] || '').trim()
    if (!host) return null

    const port = parseInt(conn['Port'] || '22', 10) || 22
    const user = (auth['UserName'] || '').trim()

    const forwardedPorts: ForwardedPortConfig[] = []
    const count = parseInt(tunnel['Count'] || '0', 10) || 0
    for (let i = 0; i < count; i++) {
        const raw = tunnel[`Forwarding${i}`] || tunnel[`Forward${i}`] || ''
        if (!raw) continue
        const cols = raw.split(',')
        if (cols.length >= 5) {
            const typeCode = cols[0].trim()
            const type: 'Local' | 'Remote' | 'Dynamic' =
                typeCode === '1' ? 'Remote' : typeCode === '2' ? 'Dynamic' : 'Local'
            forwardedPorts.push({
                type,
                host: cols[1]?.trim() || '127.0.0.1',
                port: parseInt(cols[2], 10) || 0,
                targetAddress: type === 'Dynamic' ? '' : (cols[3]?.trim() || '127.0.0.1'),
                targetPort: type === 'Dynamic' ? 0 : (parseInt(cols[4], 10) || 0),
                description: cols[5]?.trim() || '',
            })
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
        forwardedPorts,
    }
}

function parseXshellArchive(bytes: Uint8Array): ImportedSession[] {
    const { entries } = extractZipEntries(bytes)
    const sessions: ImportedSession[] = []
    for (const entry of entries) {
        if (!entry.path.toLowerCase().endsWith('.xsh')) continue
        const baseName = entry.path.replace(/\\/g, '/').split('/').pop() || 'session.xsh'
        const groupName = extractGroupFromArchivePath(entry.path)
        const text = decodeBytes(entry.data)
        const parsed = parseXshellFile(text, baseName, groupName)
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
                })
            } else {
                walk(child, [...pathStack, keyName])
            }
        }
    }

    walk(sessionsRoot, [])
    return sessions
}

export async function parseImportedFiles(
    files: File[],
    source: ImportSourceType = 'auto',
): Promise<ImportedSession[]> {
    const results: ImportedSession[] = []

    for (const file of files) {
        const lower = file.name.toLowerCase()
        const relPath = (file as any).webkitRelativePath || ''

        if (source === 'xshell' || (source === 'auto' && (lower.endsWith('.xts') || lower.endsWith('.xsh')))) {
            if (lower.endsWith('.xts')) {
                const bytes = new Uint8Array(await file.arrayBuffer())
                results.push(...parseXshellArchive(bytes))
            } else if (lower.endsWith('.xsh')) {
                const text = decodeBytes(new Uint8Array(await file.arrayBuffer()))
                const parsed = parseXshellFile(text, file.name, extractGroupFromRelativePath(relPath))
                if (parsed) results.push(parsed)
            }
        } else if (source === 'mobaxterm' || (source === 'auto' && lower.endsWith('.mxtsessions'))) {
            const text = decodeBytes(new Uint8Array(await file.arrayBuffer()))
            results.push(...parseMobaXtermFile(text))
        } else if (source === 'securecrt' || (source === 'auto' && (lower.endsWith('.ini') || lower.endsWith('.xml')))) {
            if (lower.endsWith('.xml')) {
                const text = decodeBytes(new Uint8Array(await file.arrayBuffer()))
                results.push(...parseSecureCrtXml(text))
            } else if (lower.endsWith('.ini')) {
                const text = decodeBytes(new Uint8Array(await file.arrayBuffer()))
                const parsed = parseSecureCrtIni(text, file.name, relPath)
                if (parsed) results.push(parsed)
            }
        }
    }

    return results
}
