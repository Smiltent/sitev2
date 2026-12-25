
import { Marked, type Tokens } from "marked"
import path from "node:path"
import fs from "node:fs"

export interface Post {
    slug: string
    title: string
    description: string
    date: string
    time: string
    image: string | null
    html: string
    hidden: boolean
    meta: Record<string, string>
}

export function timeAgo(dateStr: string, timeStr: string): string {
    const parts = dateStr.split(".").map(Number)
    const timeParts = timeStr.split(":").map(Number)
    const day = parts[0] ?? 0
    const month = parts[1] ?? 0
    const year = parts[2] ?? 0
    const hours = timeParts[0] ?? 0
    const minutes = timeParts[1] ?? 0
    const posted = new Date(year, month - 1, day, hours, minutes)
    const now = new Date()
    const seconds = Math.floor((now.getTime() - posted.getTime()) / 1000)

    if (seconds < 0) return "just now"

    const intervals: [number, string][] = [
        [31536000, "year"],
        [2592000, "month"],
        [604800, "week"],
        [86400, "day"],
        [3600, "hour"],
        [60, "minute"],
    ]

    for (const [secs, label] of intervals) {
        const count = Math.floor(seconds / secs)
        if (count >= 1) {
            return `${count} ${label}${count > 1 ? "s" : ""} ago`
        }
    }

    return "just now"
}

const dir = path.join(process.cwd(), "blog")
let posts = new Map<string, Post>()

const RESERVED_IDS = ["header", "content", "footer"]

function slugify(html: string): string {
    const plain = html
        .replace(/<[^>]+>/g, "")
        .replace(/&#39;|&apos;/g, "'")
        .replace(/&quot;/g, '"')
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/['’`]/g, "")
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, "-")
        .replace(/^-+|-+$/g, "")

    return plain || "section"
}

function renderMarkdown(content: string): string {
    const used = new Set<string>(RESERVED_IDS)

    const parser = new Marked({
        renderer: {
            link(token: Tokens.Link) {
                const text = this.parser.parseInline(token.tokens)
                const title = token.title ? ` title="${token.title}"` : ""
                const ext = /^(https?:)?\/\//i.test(token.href)

                const attrs = ext ? ' target="_blank"' : ""
                return `<a href="${token.href}"${title}${attrs}>${text}</a>`
            },
            heading(token: Tokens.Heading) {
                const text = this.parser.parseInline(token.tokens)
                const base = slugify(text)
                let id = base
                let i = 1
                while (used.has(id)) {
                    id = `${base}-${i++}`
                }
                used.add(id)

                const hashes = "#".repeat(token.depth)
                if (/<a[\s>]/i.test(text)) {
                    return `<h${token.depth} id="${id}"><a class="heading-link heading-hash" href="#${id}">${hashes}</a>${text}</h${token.depth}>\n`
                }

                return `<h${token.depth} id="${id}"><a class="heading-link" href="#${id}"><span class="heading-hash" aria-hidden="true">${hashes}</span>${text}</a></h${token.depth}>\n`
            }
        }
    })

    return parser.parse(content, { async: false })
}

function parse(filename: string): Post | null {
    const raw = fs.readFileSync(path.join(dir, filename), "utf8")
    const { meta, content } = frontMeta(raw)

    const title = meta["title"]
    const description = meta["description"]
    const date = meta["date"]
    const time = meta["time"]
    if (!title || !description || !date || !time) return null

    return {
        slug: filename.slice(0, -3),
        title,
        description,
        date,
        time,
        image: meta["image"] || null,
        html: renderMarkdown(content),
        hidden: meta["hidden"] === "true",
        meta
    }
}

function frontMeta(raw: string): { meta: Record<string, string>, content: string } {
    const meta: Record<string, string> = {}
    if (!raw.startsWith('---')) return { meta, content: raw }

    const end = raw.indexOf("\n---", 3)
    if (end === -1) return { meta, content: raw }

    for (const line of raw.slice(3, end).split('\n')) {
        const sep = line.indexOf(":")
        if (sep === -1) continue

        const key = line.slice(0, sep).trim()
        const value = line.slice(sep + 1).trim()
        if (key) {
            meta[key] = value
        }
    }

    return { meta, content: raw.slice(end + 4).replace(/^\r?\n/, "")}
}

export function loadPosts() {
    const next = new Map<string, Post>()

    for (const file of fs.readdirSync(dir)) {
        try {
            const post = parse(file)
            if (post) {
                next.set(post.slug, post)
            }
        } catch (err) {
            console.error(`Failed to parse ${file}: ${err}`)
        }
    }

    posts = next
    console.debug(`Loaded ${posts.size} post(s)`)
}

export const getPost = (slug: string) => posts.get(slug) ?? null
const toTime = (p: Post) => {
    const [d, m, y] = p.date.split(".").map(Number)
    const [h, min] = p.time.split(":").map(Number)
    return new Date(y ?? 0, (m ?? 1) - 1, d ?? 1, h ?? 0, min ?? 0).getTime()
}

export const getPosts = () => [...posts.values()]
    .filter(p => !p.hidden)
    .sort((a, b) => toTime(b) - toTime(a))
export const postCount = () => [...posts.values()].filter(p => !p.hidden).length

// hot reload
let debounce: ReturnType<typeof setTimeout>
fs.watch(dir, () => {
    clearTimeout(debounce)
    debounce = setTimeout(loadPosts, 250)
})