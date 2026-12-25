import P99

Icon {
    property string kind: "task"
    name: "kind-" + kind
    size: 16
    colour: Theme.kind(kind)
}
