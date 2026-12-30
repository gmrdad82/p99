#include <QtCore/QByteArray>
#include <QtCore/QEvent>
#include <QtCore/QUrl>
#include <QtCore/QDir>
#include <QtCore/QStandardPaths>
#include <QtCore/QString>
#include <QtGui/QDesktopServices>
#include <QtGui/QFileOpenEvent>
#include <QtGui/QGuiApplication>
#include <QtGui/QIcon>
#include <QtGui/QStyleHints>
#include <QtQml/QQmlApplicationEngine>
#include <QtQml/QQmlContext>

#include "device.h"
#include "files.h"
#include "guard.h"
#include "instance.h"
#include "limiter.h"
#if defined(Q_OS_ANDROID) || defined(Q_OS_IOS)
#include "video.h"
#endif
#include "voice.h"

#if defined(Q_OS_IOS) || defined(Q_OS_ANDROID)
#include "push.h"
#endif

#if defined(Q_OS_IOS)
#include "pace.h"
#endif

#if defined(Q_OS_WIN)
#include <qt_windows.h>
#elif !defined(Q_OS_ANDROID) && !defined(Q_OS_IOS)
#include <QtCore/QThread>
#include <signal.h>
#endif

#if defined(Q_OS_ANDROID)
#include <QtCore/QJniEnvironment>
#include <QtCore/QJniObject>
#endif

#if defined(Q_OS_ANDROID) && defined(P99_WITH_CORE)
extern "C" void p99_android_start(void* vm, void* context);
#endif

namespace {

void waitFor(int argc, char* argv[])
{
#if !defined(Q_OS_ANDROID) && !defined(Q_OS_IOS)
    for (int i = 1; i < argc; ++i) {
        const QByteArray arg(argv[i]);
        if (!arg.startsWith("--after="))
            continue;
        bool ok = false;
        const long pid = arg.mid(8).toLong(&ok);
        if (!ok || pid <= 1)
            return;
#if defined(Q_OS_WIN)
        if (HANDLE before = OpenProcess(SYNCHRONIZE, FALSE, static_cast<DWORD>(pid))) {
            WaitForSingleObject(before, 15000);
            CloseHandle(before);
        }
#else
        for (int tries = 0; tries < 150 && kill(static_cast<pid_t>(pid), 0) == 0; ++tries)
            QThread::msleep(100);
#endif
        return;
    }
#else
    Q_UNUSED(argc);
    Q_UNUSED(argv);
#endif
}

bool asked(int argc, char* argv[], const char* word, bool prefix)
{
    for (int i = 1; i < argc; ++i) {
        const QByteArray arg(argv[i]);
        if (prefix ? arg.startsWith(word) : arg == word)
            return true;
    }
    return false;
}

#if defined(Q_OS_MACOS)
class Opened : public QObject
{
public:
    explicit Opened(Instance* instance)
        : m_instance(instance)
    {
    }

    bool eventFilter(QObject* watched, QEvent* event) override
    {
        if (event->type() != QEvent::FileOpen)
            return QObject::eventFilter(watched, event);
        const QUrl url = static_cast<QFileOpenEvent*>(event)->url();
        if (url.scheme() != QStringLiteral("p99"))
            return QObject::eventFilter(watched, event);
        emit m_instance->raised();
        emit m_instance->linked(url.toString());
        return true;
    }

private:
    Instance* m_instance;
};
#endif

QString demoHome()
{
    const QByteArray set = qgetenv("P99_DEMO_HOME");
    if (!set.isEmpty())
        return QString::fromLocal8Bit(set);
#if defined(Q_OS_WIN)
    return qEnvironmentVariable("LOCALAPPDATA") + QStringLiteral("/p99-demo");
#else
    QByteArray state = qgetenv("XDG_STATE_HOME");
    if (state.isEmpty())
        state = qgetenv("HOME") + "/.local/state";
    return QString::fromLocal8Bit(state) + QStringLiteral("/p99-demo");
#endif
}

void enterDemoHome()
{
    const QString home = demoHome();
    const char* names[][2] = {
        { "XDG_CONFIG_HOME", "config" },
        { "XDG_DATA_HOME", "data" },
        { "XDG_CACHE_HOME", "cache" },
        { "XDG_STATE_HOME", "state" },
#if defined(Q_OS_WIN)
        { "APPDATA", "config" },
        { "LOCALAPPDATA", "data" },
#endif
    };
    for (const auto& pair : names) {
        const QString dir = home + QLatin1Char('/') + QLatin1String(pair[1]);
        QDir().mkpath(dir);
        qputenv(pair[0], dir.toLocal8Bit());
    }
    qputenv("P99_CONFIG", (home + QStringLiteral("/config/p99/config.toml")).toLocal8Bit());
    qunsetenv("P99_KEY");
    qunsetenv("P99_TOKEN");
}

}

int main(int argc, char* argv[])
{
    if (asked(argc, argv, "--demo", false))
        enterDemoHome();
    if (asked(argc, argv, "shot=", true) && qgetenv("QT_QPA_PLATFORM").isEmpty())
        qputenv("QT_QPA_PLATFORM", "offscreen");
    QGuiApplication::setDesktopFileName(QStringLiteral("p99"));
    qputenv("QML_XHR_ALLOW_FILE_READ", "1");
    QGuiApplication app(argc, argv);
#if defined(Q_OS_LINUX) && !defined(Q_OS_ANDROID)
    app.styleHints()->setWheelScrollLines(5);
#endif
    limitFrames(app);
    QGuiApplication::setApplicationName(QStringLiteral("p99-app"));
    QGuiApplication::setApplicationDisplayName(QStringLiteral("P99"));
    QGuiApplication::setApplicationVersion(QStringLiteral(P99_VERSION));
    QGuiApplication::setOrganizationDomain(QStringLiteral("pitomd.com"));
#if !defined(Q_OS_MACOS)
    QGuiApplication::setWindowIcon(QIcon(QStringLiteral(":/qt/qml/P99/marks/p99-icon.png")));
#endif
#if defined(Q_OS_IOS)
    if (!QDir(QDir::homePath() + QStringLiteral("/.local")).exists()) {
        const QString base = QStandardPaths::writableLocation(QStandardPaths::AppDataLocation);
        const char* names[][2] = {
            { "XDG_CONFIG_HOME", "config" },
            { "XDG_DATA_HOME", "data" },
            { "XDG_CACHE_HOME", "cache" },
            { "XDG_STATE_HOME", "state" },
        };
        for (const auto& pair : names) {
            const QString dir = base + QLatin1Char('/') + QLatin1String(pair[1]);
            QDir().mkpath(dir);
            qputenv(pair[0], dir.toLocal8Bit());
        }
    }
#endif
#if defined(Q_OS_ANDROID)
    if (qgetenv("HOME").isEmpty())
        qputenv("HOME", QStandardPaths::writableLocation(QStandardPaths::AppDataLocation).toLocal8Bit());
#if defined(P99_WITH_CORE)
    {
        QJniEnvironment jni;
        const QJniObject context = QNativeInterface::QAndroidApplication::context();
        p99_android_start(QJniEnvironment::javaVM(), jni->NewGlobalRef(context.object()));
    }
#endif
#endif
#if defined(Q_OS_WIN)
    Instance instance(QStringLiteral("p99-app-") + qEnvironmentVariable("USERNAME"));
#else
    Instance instance(QStringLiteral("p99-app-") + QString::fromLocal8Bit(qgetenv("USER")));
#endif
    const bool lone = asked(argc, argv, "--demo", false) || asked(argc, argv, "shot=", true);
#if !defined(Q_OS_ANDROID) && !defined(Q_OS_IOS)
    if (!lone) {
        waitFor(argc, argv);
        QStringList links;
        for (const QString& arg : app.arguments().mid(1))
            if (arg.startsWith(QStringLiteral("p99://")) || arg.startsWith(QStringLiteral("https://")) || arg.startsWith(QStringLiteral("http://")))
                links << arg;
        if (instance.handedOver(links))
            return 0;
        instance.listen();
    }
#if defined(Q_OS_MACOS)
    Opened opened(&instance);
    if (!lone)
        app.installEventFilter(&opened);
#endif
#endif
    QQmlApplicationEngine engine;
    engine.rootContext()->setContextProperty(QStringLiteral("p99Instance"), lone ? nullptr : &instance);
#if defined(Q_OS_IOS) || defined(Q_OS_ANDROID)
    Push push;
    engine.rootContext()->setContextProperty(QStringLiteral("p99Push"), &push);
    QDesktopServices::setUrlHandler(QStringLiteral("p99"), &push, "link");
    QDesktopServices::setUrlHandler(QStringLiteral("https"), &push, "link");
#endif
    Files files(QStandardPaths::writableLocation(QStandardPaths::CacheLocation));
    engine.rootContext()->setContextProperty(QStringLiteral("p99Files"), &files);
    Voice voice(QStandardPaths::writableLocation(QStandardPaths::CacheLocation));
    engine.rootContext()->setContextProperty(QStringLiteral("p99Voice"), &voice);
#if defined(Q_OS_ANDROID) || defined(Q_OS_IOS)
    Video video;
    engine.rootContext()->setContextProperty(QStringLiteral("p99Video"), &video);
#endif
    Guard guard;
    engine.rootContext()->setContextProperty(QStringLiteral("p99Guard"), &guard);
    Device device;
    engine.rootContext()->setContextProperty(QStringLiteral("p99Device"), &device);
    QObject::connect(&engine, &QQmlApplicationEngine::objectCreationFailed, &app, [] { QCoreApplication::exit(1); }, Qt::QueuedConnection);
    engine.loadFromModule("P99", "Main");
#if defined(Q_OS_IOS)
    for (QObject* root : engine.rootObjects())
        paceFastest(root);
#endif
#if defined(Q_OS_ANDROID)
    push.attach();
#endif
#if defined(Q_OS_IOS) || defined(Q_OS_ANDROID)
    const int code = app.exec();
    QDesktopServices::unsetUrlHandler(QStringLiteral("p99"));
    QDesktopServices::unsetUrlHandler(QStringLiteral("https"));
    return code;
#else
    return app.exec();
#endif
}
