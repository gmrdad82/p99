#[cxx_qt::bridge]
pub mod qobject {
    unsafe extern "C++" {
        include!("cxx-qt-lib/qstring.h");
        type QString = cxx_qt_lib::QString;
    }

    extern "RustQt" {
        #[qobject]
        #[qml_element]
        #[qproperty(QString, kind)]
        #[qproperty(bool, available)]
        #[qproperty(QString, last_view, cxx_name = "lastView")]
        #[qproperty(QString, settings_at_start, cxx_name = "settingsAtStart")]
        type CoreBackend = super::CoreBackendRust;

        #[qinvokable]
        fn start(self: Pin<&mut Self>);

        #[qinvokable]
        fn begin(self: Pin<&mut Self>);

        #[qinvokable]
        #[cxx_name = "atOnce"]
        fn at_once(self: &Self, what: &QString, args: &QString, warm: bool) -> QString;

        #[qinvokable]
        fn call(self: Pin<&mut Self>, id: i32, what: &QString, args: &QString);

        #[qinvokable]
        #[cxx_name = "keepView"]
        fn keep_view(self: Pin<&mut Self>, link: &QString);

        #[qinvokable]
        #[cxx_name = "localLink"]
        fn local_link(self: &Self, link: &QString) -> QString;

        #[qinvokable]
        fn notify(
            self: Pin<&mut Self>,
            space: &QString,
            key: &QString,
            title: &QString,
            text: &QString,
        );

        #[qinvokable]
        fn unnotify(self: Pin<&mut Self>, space: &QString, key: &QString);

        #[qsignal]
        fn answered(self: Pin<&mut Self>, id: i32, ok: bool, json: &QString);

        #[qsignal]
        fn happened(self: Pin<&mut Self>, json: &QString);
    }

    impl cxx_qt::Threading for CoreBackend {}
}

use core::pin::Pin;
use std::sync::Arc;
use std::sync::mpsc::{self, Sender};

use cxx_qt::{CxxQtType, Threading};
use cxx_qt_lib::QString;
use serde_json::{Value, json};

use crate::engine::{CoreEngine, Failure, Sink, options};

struct Job {
    id: i32,
    what: String,
    args: Value,
}

pub struct CoreBackendRust {
    kind: QString,
    available: bool,
    last_view: QString,
    settings_at_start: QString,
    engine: Option<Arc<CoreEngine>>,
    begun: bool,
    jobs: Option<Sender<Job>>,
}

impl Default for CoreBackendRust {
    fn default() -> Self {
        CoreBackendRust {
            kind: QString::from("core"),
            available: true,
            last_view: QString::default(),
            settings_at_start: QString::default(),
            engine: None,
            begun: false,
            jobs: None,
        }
    }
}

type Handle = cxx_qt::CxxQtThread<qobject::CoreBackend>;

fn answer(thread: &Handle, id: i32, outcome: Result<Value, Failure>) {
    let (ok, text) = match outcome {
        Ok(value) => (true, value.to_string()),
        Err(failure) => (false, failure.json()),
    };
    let _ = thread.queue(move |backend| backend.answered(id, ok, &QString::from(&text)));
}

fn run_job(engine: &CoreEngine, thread: &Handle, job: Job) {
    let outcome = engine.call(&job.what, job.args);
    answer(thread, job.id, outcome);
}

impl qobject::CoreBackend {
    pub fn start(mut self: Pin<&mut Self>) {
        if self.engine.is_some() {
            return;
        }
        let thread = self.qt_thread();
        let events = thread.clone();
        let sink: Sink = Arc::new(move |text: String| {
            let _ = events.queue(move |backend| backend.happened(&QString::from(&text)));
        });
        let engine = match CoreEngine::open(options(), sink) {
            Ok(engine) => {
                engine.apply_staged();
                engine.note_open();
                Arc::new(engine)
            }
            Err(failure) => {
                eprintln!("p99-app: {}", failure.message);
                let said =
                    json!({ "event": "said", "space": "", "text": failure.message }).to_string();
                self.as_mut().set_available(false);
                self.as_mut().happened(&QString::from(&said));
                return;
            }
        };
        if let Some(link) = engine.last_view() {
            self.as_mut().set_last_view(QString::from(&link));
        }
        if let Ok(settings) = engine.call("settings", Value::Null) {
            self.as_mut()
                .set_settings_at_start(QString::from(&settings.to_string()));
        }
        let (sender, receiver) = mpsc::channel::<Job>();
        let worker = engine.clone();
        let _ = std::thread::Builder::new()
            .name("p99-app-core".into())
            .spawn(move || {
                for job in receiver {
                    run_job(&worker, &thread, job);
                }
            });
        let mut rust = self.as_mut().rust_mut();
        rust.engine = Some(engine);
        rust.jobs = Some(sender);
    }

    pub fn begin(mut self: Pin<&mut Self>) {
        if self.begun {
            return;
        }
        if let Some(engine) = self.engine.clone() {
            self.as_mut().rust_mut().begun = true;
            let _ = std::thread::Builder::new()
                .name("p99-app-begin".into())
                .spawn(move || engine.begin());
        }
    }

    pub fn at_once(&self, what: &QString, args: &QString, warm: bool) -> QString {
        let args = serde_json::from_str(&args.to_string()).unwrap_or(Value::Null);
        self.engine
            .as_ref()
            .and_then(|engine| engine.at_once(&what.to_string(), args, warm))
            .map(|value| QString::from(&value.to_string()))
            .unwrap_or_default()
    }

    pub fn call(self: Pin<&mut Self>, id: i32, what: &QString, args: &QString) {
        let what = what.to_string();
        let args = serde_json::from_str(&args.to_string()).unwrap_or(Value::Null);
        let job = Job { id, what, args };
        let Some(engine) = self.engine.clone() else {
            answer(
                &self.qt_thread(),
                id,
                Err(Failure::new("Offline", "P99's core isn't running.")),
            );
            return;
        };
        if engine.slow(&job.what) {
            let thread = self.qt_thread();
            std::thread::spawn(move || run_job(&engine, &thread, job));
            return;
        }
        if let Some(jobs) = &self.jobs
            && let Err(mpsc::SendError(job)) = jobs.send(job)
        {
            let thread = self.qt_thread();
            std::thread::spawn(move || run_job(&engine, &thread, job));
        }
    }

    pub fn keep_view(mut self: Pin<&mut Self>, link: &QString) {
        let text = link.to_string();
        if let Some(engine) = &self.engine {
            engine.keep_view(&text);
        }
        self.as_mut().set_last_view(QString::from(&text));
    }

    pub fn local_link(&self, link: &QString) -> QString {
        let text = link.to_string();
        match &self.engine {
            Some(engine) => QString::from(&engine.local_link(&text)),
            None => QString::from(&text),
        }
    }

    pub fn notify(
        self: Pin<&mut Self>,
        space: &QString,
        key: &QString,
        title: &QString,
        text: &QString,
    ) {
        if let Some(engine) = &self.engine {
            engine.notify(
                &space.to_string(),
                &key.to_string(),
                &title.to_string(),
                &text.to_string(),
            );
        }
    }

    pub fn unnotify(self: Pin<&mut Self>, space: &QString, key: &QString) {
        if let Some(engine) = &self.engine {
            engine.unnotify(&space.to_string(), &key.to_string());
        }
    }
}
