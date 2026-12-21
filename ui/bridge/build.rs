use cxx_qt_build::{CxxQtBuilder, QmlModule};

fn main() {
    CxxQtBuilder::new_qml_module(QmlModule::new("P99Core"))
        .qt_module("Qml")
        .files(["src/backend.rs"])
        .build();
}
