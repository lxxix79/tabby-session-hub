import * as fs from 'fs'
import * as path from 'path'
import { SessionLogMode } from './types'

export function sanitizeFilePart(input: string): string {
    return (input || 'session')
        .replace(/[\x00-\x1f\\/:*?"<>|]/g, '_')
        .replace(/\s+/g, '_')
        .replace(/^\.+/, '_')
        .slice(0, 120)
}

export function buildLogBaseName(template: string, sessionName: string, now = new Date()): string {
    const pad = (n: number) => String(n).padStart(2, '0')
    const date = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`
    const time = `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
    const safeSession = sanitizeFilePart(sessionName)

    const rendered = (template || '{session}-{date}-{time}')
        .replace(/\{session\}/g, safeSession)
        .replace(/\{date\}/g, date)
        .replace(/\{time\}/g, time)
        .replace(/\.log$/i, '')

    return sanitizeFilePart(rendered) || `${safeSession}-${date}-${time}`
}

export function formatLogTimestamp(now = new Date()): string {
    const pad = (n: number) => String(n).padStart(2, '0')
    const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
    const time = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`
    return `[${date} ${time}] `
}

type ParserState = 'NORMAL' | 'ESC' | 'CSI' | 'OSC' | 'OSC_ESC'

class CleanTerminalFilter {
    private state: ParserState = 'NORMAL'
    private csiParams = ''
    private lineBuf: string[] = []
    private cursor = 0

    constructor(private onEmit: (chunk: string) => void) {}

    feed(text: string): void {
        for (let i = 0; i < text.length; i++) {
            const ch = text[i]
            const code = text.charCodeAt(i)

            if (this.state === 'NORMAL') {
                if (code === 0x1b) {
                    this.state = 'ESC'
                } else if (ch === '\r') {
                    this.cursor = 0
                } else if (ch === '\n') {
                    const cleanLine = this.lineBuf.join('').replace(/[ \t]+$/, '')
                    this.onEmit(cleanLine + '\n')
                    this.lineBuf = []
                    this.cursor = 0
                } else if (code === 0x08 || code === 0x7f) {
                    if (this.cursor > 0) this.cursor--
                } else if (ch === '\t' || code >= 0x20) {
                    this.lineBuf[this.cursor] = ch
                    this.cursor++
                }
            } else if (this.state === 'ESC') {
                if (ch === '[') {
                    this.state = 'CSI'
                    this.csiParams = ''
                } else if (ch === ']') {
                    this.state = 'OSC'
                } else {
                    this.state = 'NORMAL'
                }
            } else if (this.state === 'CSI') {
                if (code >= 0x40 && code <= 0x7e) {
                    this.handleCsi(ch, this.csiParams)
                    this.state = 'NORMAL'
                    this.csiParams = ''
                } else {
                    this.csiParams += ch
                }
            } else if (this.state === 'OSC') {
                if (code === 0x07) {
                    this.state = 'NORMAL'
                } else if (code === 0x1b) {
                    this.state = 'OSC_ESC'
                }
            } else if (this.state === 'OSC_ESC') {
                this.state = 'NORMAL'
            }
        }
    }

    private handleCsi(cmd: string, params: string): void {
        const n = parseInt(params.split(';')[0] || '1', 10) || 1
        if (cmd === 'K') {
            const mode = parseInt(params || '0', 10) || 0
            if (mode === 0) {
                this.lineBuf.length = this.cursor
            } else if (mode === 2) {
                this.lineBuf = []
                this.cursor = 0
            }
        } else if (cmd === 'P') {
            this.lineBuf.splice(this.cursor, n)
        } else if (cmd === 'D') {
            this.cursor = Math.max(0, this.cursor - n)
        } else if (cmd === 'C') {
            this.cursor = Math.min(this.lineBuf.length, this.cursor + n)
        }
    }

    flush(): void {
        if (this.lineBuf.length > 0) {
            const cleanLine = this.lineBuf.join('').replace(/[ \t]+$/, '')
            if (cleanLine) this.onEmit(cleanLine + '\n')
            this.lineBuf = []
            this.cursor = 0
        }
    }
}

export class SessionLogWriter {
    private stream: fs.WriteStream | null = null
    private cleanFilter: CleanTerminalFilter | null = null
    private rawLineStart = true
    public readonly fullPath: string

    constructor(
        directory: string,
        baseName: string,
        private mode: SessionLogMode,
        private timestamp = false,
    ) {
        const safeDir = directory.trim()
        fs.mkdirSync(safeDir, { recursive: true, mode: 0o700 })
        const fileName = baseName.toLowerCase().endsWith('.log') ? baseName : `${baseName}.log`
        this.fullPath = path.join(safeDir, fileName)
        this.stream = fs.createWriteStream(this.fullPath, { flags: 'a', encoding: 'utf8', mode: 0o600 })

        if (this.mode === 'clean') {
            this.cleanFilter = new CleanTerminalFilter(chunk => {
                const out = this.timestamp ? `${formatLogTimestamp()}${chunk}` : chunk
                this.stream?.write(out)
            })
        }
    }

    private writeRawWithTimestamp(text: string): void {
        if (!this.stream || !text) return
        let out = ''
        let cursor = 0
        while (cursor < text.length) {
            if (this.rawLineStart) {
                out += formatLogTimestamp()
                this.rawLineStart = false
            }
            const nlIdx = text.indexOf('\n', cursor)
            if (nlIdx === -1) {
                out += text.slice(cursor)
                break
            }
            out += text.slice(cursor, nlIdx + 1)
            cursor = nlIdx + 1
            this.rawLineStart = true
        }
        this.stream.write(out)
    }

    write(data: any): void {
        if (!this.stream) return
        const text = typeof data === 'string'
            ? data
            : Buffer.isBuffer(data)
                ? data.toString('utf8')
                : String(data ?? '')

        if (this.mode === 'raw') {
            if (this.timestamp) {
                this.writeRawWithTimestamp(text)
            } else {
                this.stream.write(text)
            }
        } else {
            this.cleanFilter?.feed(text)
        }
    }

    close(): void {
        if (this.cleanFilter) {
            this.cleanFilter.flush()
            this.cleanFilter = null
        }
        if (this.stream) {
            this.stream.end()
            this.stream = null
        }
    }
}
