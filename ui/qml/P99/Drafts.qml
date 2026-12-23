pragma Singleton
import QtQuick

QtObject {
    property var kept: ({})
    signal emptied()

    function has(name) {
        return name.length > 0 && kept[name] !== undefined
    }

    function get(name, other) {
        return has(name) ? kept[name] : other
    }

    function put(name, value, fresh) {
        if (!name.length)
            return
        if (value === fresh) {
            drop(name)
            return
        }
        if (kept[name] === value)
            return
        const next = Object.assign({}, kept)
        next[name] = value
        kept = next
    }

    function drop(name, only) {
        if (!has(name) || (only !== undefined && kept[name] !== only))
            return
        const next = Object.assign({}, kept)
        delete next[name]
        kept = next
    }

    function forget(prefix, end) {
        const next = {}
        for (const name in kept)
            if (name.indexOf(prefix) !== 0 || (end !== undefined && !name.endsWith(end)))
                next[name] = kept[name]
        kept = next
    }

    function move(from, to) {
        const next = {}
        for (const name in kept)
            next[name.endsWith(":" + from) ? name.slice(0, name.length - from.length) + to : name] = kept[name]
        kept = next
    }

    function forgetAll() {
        kept = {}
        emptied()
    }
}
