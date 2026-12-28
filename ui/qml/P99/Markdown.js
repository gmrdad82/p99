.pragma library

const TURNS = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g

const KEYED = /(?:([a-z0-9][a-z0-9-]{0,62})\/)?((?:BUG|FTR|IMP|ASK|TSK|VID|FEAT|Q|TASK)-[1-9]\d{0,14})/g
const CARD_URL = /^(?:p99:\/\/card\/(?:([^\/?#\s]+)\/)?|https?:\/\/[^\/?#\s]+\/(?:_p99\/)?(?:([^\/?#\s]+)\/)?)((?:BUG|FTR|IMP|ASK|TSK|VID|FEAT|Q|TASK)-[1-9]\d{0,14})\/?$/i
const UNREAD = /[a-z][a-z0-9+.-]*:\/\/[^\s<>"'`]+|<[a-z][a-z0-9-]*\s[^<>]*>/gi
const LOGO = "\uf7a1\uf7a2"
const JOINER = "\u2060"

function worded(c) {
    return !!c && (/\d/.test(c) || c.toLowerCase() !== c.toUpperCase())
}

function cardsIn(text) {
    const said = String(text).replace(UNREAD, m => "\u0000".repeat(m.length))
    const out = []
    KEYED.lastIndex = 0
    for (let m = KEYED.exec(said); m; m = KEYED.exec(said)) {
        const end = m.index + m[0].length
        let a = m.index - 1, b = end
        while (a >= 0 && (said[a] === "*" || said[a] === "_"))
            --a
        while (said[b] === "*" || said[b] === "_")
            ++b
        const before = said[a] || "", after = said[b] || ""
        if (worded(before) || before && "/\\@.#=&%$-".indexOf(before) >= 0)
            continue
        if (worded(after) || after && "/\\@#=&%$".indexOf(after) >= 0 || (after === "." || after === "-") && worded(said[b + 1]))
            continue
        out.push({ at: m.index, end: end, space: m[1] || "", key: m[2] })
    }
    return out
}

function cardOf(url) {
    const m = CARD_URL.exec(url)
    return m ? { space: m[1] || m[2] || "", key: m[3].toUpperCase() } : null
}

function escape(s) {
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
}

function unescape(s) {
    return s.replace(/&quot;/g, "\"").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")
}

function addressOf(escaped) {
    const typed = unescape(escaped)
    const web = /^(https?:)\/\/[\/\\]*([^?#]*)(.*)$/i.exec(typed)
    try {
        const url = new URL(web ? web[1] + "//" + web[2].replace(/\\/g, "/") + web[3] : typed)
        return web && !url.hostname ? "" : url.href
    } catch (e) {
        return ""
    }
}

function hostOf(address) {
    const m = /^https?:\/\/(?:[^\/?#]*@)?([^\/?#]+)/.exec(address)
    return m ? m[1] : ""
}

function hostTyped(label) {
    const m = /^https?:\/\/([^\/?#\\@]+)(?=[\/?#]|$)/i.exec(label)
    return m ? m[1].toLowerCase() : ""
}

function mailed(raw) {
    let to = raw
    try {
        to = decodeURIComponent(raw)
    } catch (e) {}
    return (/^[!-~]+$/.test(to) ? to : raw).trim()
}

function mailTo(url) {
    const m = /^mailto:([^?#]*)\??([^#]*)/i.exec(url)
    if (!m)
        return ""
    const more = m[2].split("&").map(field => (/^(?:to|cc|bcc)=(.*)$/i.exec(field) || ["", ""])[1])
    const all = [].concat(...[m[1]].concat(more).map(list => list.split(/,|%2c/i))).map(mailed).filter(to => to.length > 0)
    const named = all.slice(0, 3).join(", ")
    return all.length > 3 ? named + " and " + (all.length - 3) + " more" : named || "e-mail"
}

function placeOf(address, label) {
    const host = hostOf(address)
    const name = host || mailTo(address) || address.replace(/^p99:\/\//i, "p99 · ")
    return (host ? hostTyped(label) === host : label === escape(name)) ? "" : " (" + escape(name) + ")"
}

function inline(text, colours) {
    const c = colours || {}
    const kept = []
    const told = {}
    const keep = html => {
        kept.push(html)
        return "\u0000" + (kept.length - 1) + "\u0000"
    }
    const card = (written, shown) => {
        const found = c.card ? c.card(written) : null
        if (!found)
            return ""
        const url = cardOf(written)
        const said = shown || (url ? (found.space === c.home ? "" : (found.handle || found.space) + "/") + url.key : written)
        const mark = more => " style=\"font-family:'P99 Mark'" + more + "\""
        told[kept.length] = { shown: said, written: shown || written }
        const to = "<a href=\"card:" + escape(found.space + "/" + found.key) + "\""
        return keep(to + mark(";text-decoration:none;color:#114aff") + ">\uf7a1<span style=\"color:#f2f3f5\">\uf7a2</span></a>" + to + " style=\"color:" + (c.accent || "#4b44d6") + "\"><b>" + escape(said).replace("/", "/<span" + mark("") + ">" + JOINER + "</span>") + "</b></a>")
    }
    const cards = text => {
        const pages = text.replace(/<((?:https?|p99):\/\/[^\s<>]+)>|(?:https?|p99):\/\/[^\s<>"'`\u0000]+/gi, (m, held, at) => {
            if (!held && at > 0 && worded(text[at - 1]))
                return m
            const url = held || m.replace(/[.,;:!?*_)\]]+$/, "")
            const drawn = cardOf(url) ? card(url) : ""
            return drawn.length ? drawn + (held ? "" : m.slice(url.length)) : m
        })
        let out = "", from = 0
        for (const one of cardsIn(pages)) {
            const drawn = card(pages.slice(one.at, one.end))
            if (!drawn.length)
                continue
            out += pages.slice(from, one.at) + drawn
            from = one.end
        }
        return out + pages.slice(from)
    }
    const link = (m, label, url) => {
        const to = cardOf(unescape(url))
        const own = to && unescape(label).replace(/^.*\//, "").toUpperCase() === to.key && label.indexOf("://") < 0 ? card(unescape(url), unescape(label)) : ""
        if (own.length)
            return own
        const address = addressOf(url)
        return address.length ? keep("<a href=\"" + escape(address) + "\">") + label + keep((c.sites ? placeOf(address, label) : "") + "</a>") : m
    }
    let s = escape((c.sites ? text.replace(TURNS, "") : text).replace(/[\u0000\uf7a1\uf7a2]/g, "")).replace(/`([^`]+)`/g, (m, code) => keep("<font face=\"" + (c.mono || "P99 Mono") + "\" color=\"" + (c.code || "#4f545c") + "\">" + code + "</font>"))
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)\u0000]+|p99:\/\/[^\s)\u0000]+|mailto:[^\s)\u0000]+)\)/g, link)
    if (c.files)
        s = s.replace(/\[([^\]]+)\]\((p99:\d{1,12})\)/g, (m, label, url) => keep("<a href=\"" + url + "\">") + label + keep("</a>"))
    if (c.card) {
        let within = false
        s = s.split(/(\u0000\d+\u0000)/).map((part, i) => {
            if (i % 2 === 0)
                return within ? part : escape(cards(unescape(part)))
            const held = kept[+part.slice(1, -1)]
            within = held.indexOf("<a ") === 0 && held.indexOf("</a>") < 0 || within && held.indexOf("</a>") < 0
            return part
        }).join("")
    }
    s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)\u0000]+)/g, (m, lead, url) => lead + link(url, url, url))
    s = s.replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    s = s.replace(/__([^_]+)__/g, "<b>$1</b>")
    s = s.replace(/(^|[^*\w])\*([^*\s][^*]*)\*/g, "$1<i>$2</i>")
    s = s.replace(/(^|\s)@([a-z0-9][a-z0-9._-]*[a-z0-9])/gi, (m, lead, user) => lead + "<font color=\"" + (c.accent || "#4b44d6") + "\"><b>@" + user + "</b></font>")
    return s.replace(/\u0000(\d+)\u0000/g, (m, n) => {
        if (c.drawn && told[n])
            c.drawn(told[n])
        return kept[+n]
    })
}

function rich(html, colours, height) {
    return "<p style=\"margin:0;line-height:" + Math.round(height * 100) + "%\">" + html.replace(/ face="[^"]*"/g, "").replace(/(<a href="[^"]*")>/g, "$1 style=\"color:" + (colours.accent || "#4b44d6") + "\">") + "</p>"
}

function wanted(blocks) {
    const out = []
    const ask = { card: written => { if (out.indexOf(written) < 0) out.push(written); return null } }
    const read = text => { if (/-\d/.test(text)) inline(text, ask) }
    for (const b of blocks || []) {
        if (b.t === "table")
            [b.head].concat(b.rows).forEach(row => row.forEach(read))
        else if (b.t !== "code")
            read(b.text)
    }
    return out
}

function drawn(text, colours) {
    const out = []
    inline(text, Object.assign({}, colours, { drawn: one => out.push(one) }))
    return out
}

function ruled(html) {
    const mark = glyphs => "<span style=\"font-family:'P99 Mark'\">" + glyphs + "</span>"
    const bare = html.replace(/<a [^>]*>\uf7a1<[^>]*>\uf7a2<\/span><\/a>/g, "\u0001").replace(/<span[^>]*>\u2060<\/span>/g, "\u0002")
    return bare.replace(/<(?!\/?[bi]>)[^>]*>/g, "").replace(/\u0001/g, mark(LOGO)).replace(/\u0002/g, mark(JOINER))
}

function written(text, from, to, cards) {
    let out = "", at = 0
    for (const one of cards || []) {
        const mark = text.indexOf(LOGO, at)
        if (mark < 0)
            break
        const start = mark + LOGO.length, end = start + one.shown.length + (one.shown.indexOf("/") < 0 ? 0 : JOINER.length)
        out += text.slice(Math.max(from, at), Math.min(to, mark))
        out += from <= start && to >= end ? one.written : text.slice(Math.max(from, start), Math.max(from, Math.min(to, end)))
        at = end
    }
    return (out + text.slice(Math.max(from, at), Math.max(from, at, to))).replace(/[\uf7a1\uf7a2\u2060]/g, "")
}

function spoken(html) {
    return unescape(html.replace(/\uf7a1<[^>]*>\uf7a2/g, "card ").replace(/<[^>]*>/g, "").replace(/\u2060/g, ""))
}

function cited(md, has) {
    const ids = []
    const name = id => {
        if (has(id) && ids.indexOf(id) < 0)
            ids.push(id)
        return has(id)
    }
    let fenced = false
    const out = []
    let gap = false
    for (const line of String(md || "").replace(/\r\n?/g, "\n").split("\n")) {
        if (/^```/.test(line))
            fenced = !fenced
        if (fenced || line.indexOf("](p99:") < 0) {
            if (gap && !line.trim().length && !(out.length && out[out.length - 1].trim().length))
                continue
            gap = false
            out.push(line)
            continue
        }
        let taken = false
        const left = line.split(/(`[^`]+`)/).map((part, i) => {
            if (i % 2)
                return part
            const plain = part.replace(/!\[[^\]]*\]\(p99:(\d{1,12})(?:\s+"[^"]*")?\)/gi, (m, id) => {
                if (!name(Number(id)))
                    return m
                taken = true
                return ""
            })
            return plain.replace(/(^|[^!])\[[^\]]+\]\(p99:(\d{1,12})\)/gi, (m, lead, id) => {
                name(Number(id))
                return m
            })
        }).join("")
        gap = taken && /^\s*([-*+>]|\d+[.)])?\s*$/.test(left)
        if (!gap)
            out.push(taken ? left.replace(/\s+$/, "") : line)
    }
    return { ids: ids, text: ids.length ? out.join("\n").replace(/\s+$/, "") : String(md || "") }
}

function blocks(md) {
    const out = []
    const lines = String(md || "").replace(/\r\n?/g, "\n").split("\n")
    let para = []
    const flush = () => {
        if (para.length) {
            out.push({ t: "p", text: para.join(" ") })
            para = []
        }
    }
    for (let i = 0; i < lines.length; ++i) {
        const line = lines[i]
        if (/^```/.test(line)) {
            flush()
            const code = []
            for (++i; i < lines.length && !/^```/.test(lines[i]); ++i)
                code.push(lines[i])
            out.push({ t: "code", text: code.join("\n") })
            continue
        }
        if (/^\s*\|.*\|\s*$/.test(line) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(lines[i + 1])) {
            flush()
            const cells = l => l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(c => c.trim())
            const head = cells(line)
            const align = cells(lines[i + 1]).map(c => /^:-+:$/.test(c) ? "center" : /-+:$/.test(c) ? "right" : "left")
            const rows = []
            for (i += 2; i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i]); ++i)
                rows.push(cells(lines[i]))
            --i
            out.push({ t: "table", head: head, align: align, rows: rows, text: "" })
            continue
        }
        let m = /^(#{1,6})\s+(.*)$/.exec(line)
        if (m) {
            flush()
            out.push({ t: "h", level: m[1].length, text: m[2] })
            continue
        }
        m = /^\s*(\d+)[.)]\s+(.*)$/.exec(line)
        if (m) {
            flush()
            out.push({ t: "li", mark: m[1] + ".", text: m[2] })
            continue
        }
        m = /^\s*[-*+]\s+(.*)$/.exec(line)
        if (m) {
            flush()
            out.push({ t: "li", mark: "•", text: m[1] })
            continue
        }
        m = /^>\s?(.*)$/.exec(line)
        if (m) {
            flush()
            out.push({ t: "quote", text: m[1] })
            continue
        }
        if (!line.trim().length) {
            flush()
            continue
        }
        if (/^\*\*[^*]+\*\*$/.test(line.trim()) && para.length === 0) {
            out.push({ t: "h", level: 4, text: line.trim().slice(2, -2) })
            continue
        }
        para.push(line.trim())
    }
    flush()
    for (let i = 0; i < out.length; ++i)
        out[i].gap = i === 0 ? 0 : (out[i].t === "li" && out[i - 1].t === "li") ? 4 : out[i].t === "li" && out[i - 1].t === "h" ? 6 : 12
    return out
}
