.pragma library

const TURNS = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g

function escape(s) {
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
}

function addressOf(escaped) {
    const typed = escaped.replace(/&quot;/g, "\"").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")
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
    const keep = html => {
        kept.push(html)
        return "\u0000" + (kept.length - 1) + "\u0000"
    }
    const link = (m, label, url) => {
        const address = addressOf(url)
        return address.length ? keep("<a href=\"" + escape(address) + "\">") + label + keep((c.sites ? placeOf(address, label) : "") + "</a>") : m
    }
    let s = escape((c.sites ? text.replace(TURNS, "") : text).replace(/\u0000/g, "")).replace(/`([^`]+)`/g, (m, code) => keep("<font face=\"" + (c.mono || "P99 Mono") + "\" color=\"" + (c.code || "#4f545c") + "\">" + code + "</font>"))
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)\u0000]+|p99:\/\/[^\s)\u0000]+|mailto:[^\s)\u0000]+)\)/g, link)
    if (c.files)
        s = s.replace(/\[([^\]]+)\]\((p99:\d{1,12})\)/g, (m, label, url) => keep("<a href=\"" + url + "\">") + label + keep("</a>"))
    s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)\u0000]+)/g, (m, lead, url) => lead + link(url, url, url))
    s = s.replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    s = s.replace(/__([^_]+)__/g, "<b>$1</b>")
    s = s.replace(/(^|[^*\w])\*([^*\s][^*]*)\*/g, "$1<i>$2</i>")
    s = s.replace(/(^|\s)@([a-z0-9][a-z0-9._-]*[a-z0-9])/gi, (m, lead, user) => lead + "<font color=\"" + (c.accent || "#4b44d6") + "\"><b>@" + user + "</b></font>")
    return s.replace(/\u0000(\d+)\u0000/g, (m, n) => kept[+n])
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
