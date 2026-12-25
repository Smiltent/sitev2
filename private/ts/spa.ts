

import { initPersistant, mountView } from "./effects.ts"
import { initWS, apply } from "@/private/ts/ws.ts"

const main = () => document.querySelector<HTMLElement>(".main")

let teardown: (() => void) | null = null
let currentPath = location.pathname + location.search

function scrollToHash(hash: string) {
    if (!hash) {
        window.scrollTo({ top: 0, behavior: "instant" })
        return
    }

    const id = decodeURIComponent(hash.slice(1))
    const el = document.getElementById(id)
    if (el) {
        el.scrollIntoView()
    } else {
        window.scrollTo({ top: 0, behavior: "instant" })
    }
}

async function navigate(url: string, push: boolean = true) {
    const target = new URL(url, location.origin)
    const path = target.pathname + target.search

    document.body.classList.add("spa-loading")

    try {
        const res = await fetch(path, { headers: { "X-SPA": "1" }})
        if (!res.ok && res.status !== 404) throw new Error(`HTTP ${res.status}`)

        const finalURL = new URL(res.url, location.origin)

        if (finalURL.origin !== location.origin) {
            location.href = res.url
            return
        }

        const basePath = finalURL.pathname + finalURL.search
        const finalPath = basePath + target.hash
        const html = await res.text()
        const title = res.headers.get("X-Title")

        const container = main()
        if (!container) throw new Error("No .main cotainer")

        if (teardown) {
            teardown()
            teardown = null
        }

        container.innerHTML = html
        if (title) {
            document.title = title
        }

        currentPath = basePath
        if (push) {
            history.pushState({}, "", finalPath)
        } else if (finalPath !== location.pathname + location.search + location.hash) {
            history.replaceState({}, "", finalPath)
        }

        scrollToHash(target.hash)
        teardown = mountView(finalURL.pathname) ?? null
        apply()
    } catch (err) {
        console.error(`SPA nav failed: ${path}, err: ${err}`)
        location.href = url
    } finally {
        document.body.classList.remove("spa-loading")
    }
}

function shouldIntercept(a: HTMLAnchorElement, e: MouseEvent): boolean {
    if (e.defaultPrevented) return false
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false
    if (a.target && a.target !== "_self") return false
    if (a.origin !== location.origin) return false

    const href = a.getAttribute("href") ?? ""
    if (!href || href.startsWith("#")) return false
    if (a.pathname.startsWith("/public")) return false

    return true
}

document.addEventListener("click", (e: MouseEvent) => {
    const anchor = (e.target as HTMLElement).closest("a") as HTMLAnchorElement
    if (!anchor) return

    if (!shouldIntercept(anchor, e)) return

    const target = new URL(anchor.href)
    e.preventDefault()

    if (target.pathname === location.pathname && target.search === location.search) {
        if (target.hash) {
            history.pushState({}, "", target.pathname + target.search + target.hash)
            scrollToHash(target.hash)
        }
        return
    }
    navigate(target.href)
})

window.addEventListener("popstate", () => {
    const nextPath = location.pathname + location.search
    if (nextPath === currentPath) return
    navigate(location.href, false)
})

initPersistant()
initWS()

teardown = mountView(location.pathname) ?? null