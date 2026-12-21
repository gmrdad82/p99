.pragma library

var TABLE = null

function read(url) {
    var x = new XMLHttpRequest()
    try {
        x.open("GET", url, false)
        x.send(null)
    } catch (e) {
        return ""
    }
    return x.status === 200 || x.status === 0 ? x.responseText || "" : ""
}

function load(here) {
    if (TABLE)
        return TABLE
    var tries = [here + "keys.json", here + "../../../core/keys.json"]
    for (var i = 0; i < tries.length && !TABLE; ++i) {
        var text = read(tries[i])
        if (text.length)
            TABLE = JSON.parse(text)
    }
    if (!TABLE)
        TABLE = { groups: [], keys: [] }
    return TABLE
}

function fits(m, t, k, shift, alt, ctrl) {
    if (!!m.alt !== !!alt || !!m.ctrl !== !!ctrl)
        return false
    if (m.text !== undefined)
        return t === m.text && !(shift && /^[a-z]$/.test(m.text))
    if (k !== Qt["Key_" + m.key])
        return false
    return m.shift === undefined || !!m.shift === !!shift
}

function find(scopes, t, k, shift, alt, ctrl) {
    var rows = TABLE ? TABLE.keys : []
    for (var s = 0; s < scopes.length; ++s)
        for (var i = 0; i < rows.length; ++i) {
            var row = rows[i]
            if (row.on !== scopes[s] || row.by)
                continue
            for (var j = 0; j < row.match.length; ++j)
                if (fits(row.match[j], t, k, shift, alt, ctrl))
                    return row
        }
    return null
}

function hit(id, e) {
    var rows = TABLE ? TABLE.keys : []
    for (var i = 0; i < rows.length; ++i)
        if (rows[i].id === id) {
            for (var j = 0; j < rows[i].match.length; ++j)
                if (fits(rows[i].match[j], e.text, e.key, e.modifiers & Qt.ShiftModifier, e.modifiers & Qt.AltModifier, e.modifiers & (Qt.ControlModifier | Qt.MetaModifier)))
                    return true
            return false
        }
    return false
}

function shown(scopes) {
    var rows = TABLE ? TABLE.keys : []
    var out = []
    for (var g = 0; g < TABLE.groups.length; ++g) {
        var list = []
        for (var i = 0; i < rows.length; ++i)
            if (rows[i].group === TABLE.groups[g] && scopes.indexOf(rows[i].on) >= 0)
                list.push(rows[i])
        if (list.length)
            out.push({ name: TABLE.groups[g], keys: list })
    }
    return out
}
