#include "limiter.h"

#include <QtCore/qsystemdetection.h>

#if defined(Q_OS_ANDROID) || defined(Q_OS_IOS)
void limitFrames(QGuiApplication&)
{
}
#else

#include <QtCore/QChronoTimer>
#include <QtCore/QCoreApplication>
#include <QtCore/QEvent>
#include <QtCore/QHash>
#include <QtCore/QtEnvironmentVariables>
#include <QtGui/QGuiApplication>
#include <QtGui/QWindow>

#include <algorithm>
#include <chrono>

namespace {

using Clock = std::chrono::steady_clock;
using std::chrono::nanoseconds;

constexpr nanoseconds focused { 1'000'000'000 / 120 };
constexpr nanoseconds away { 1'000'000'000 / 30 };

class Pace : public QObject {
public:
    explicit Pace(QWindow* window)
        : QObject(window)
        , m_window(window)
    {
        m_wait.setTimerType(Qt::PreciseTimer);
        m_wait.setSingleShot(true);
        connect(&m_wait, &QChronoTimer::timeout, this, [this] { draw(); });
        connect(window, &QWindow::activeChanged, this, [this] {
            if (m_wait.isActive())
                hold();
        });
    }

    bool held()
    {
        if (m_drawing)
            return false;
        if (!m_wait.isActive() && Clock::now() >= due()) {
            mark();
            return false;
        }
        if (!m_wait.isActive())
            hold();
        return true;
    }

private:
    nanoseconds step() const { return m_window->isActive() ? focused : away; }
    Clock::time_point due() const { return m_last + step(); }

    void hold()
    {
        m_wait.setInterval(std::max(nanoseconds(0), nanoseconds(due() - Clock::now())));
        m_wait.start();
    }

    void mark()
    {
        const auto now = Clock::now();
        m_last = now - due() < step() ? due() : now;
    }

    void draw()
    {
        mark();
        m_drawing = true;
        QEvent update(QEvent::UpdateRequest);
        QCoreApplication::sendEvent(m_window, &update);
        m_drawing = false;
    }

    QWindow* m_window;
    QChronoTimer m_wait;
    Clock::time_point m_last {};
    bool m_drawing = false;
};

class Limiter : public QObject {
public:
    using QObject::QObject;

    bool eventFilter(QObject* target, QEvent* event) override
    {
        if (event->type() != QEvent::UpdateRequest)
            return false;
        auto* window = qobject_cast<QWindow*>(target);
        if (!window)
            return false;
        Pace*& pace = m_paces[target];
        if (!pace) {
            pace = new Pace(window);
            connect(target, &QObject::destroyed, this, [this, target] { m_paces.remove(target); });
        }
        return pace->held();
    }

private:
    QHash<QObject*, Pace*> m_paces;
};

}

void limitFrames(QGuiApplication& app)
{
    if (qEnvironmentVariableIsEmpty("QSG_USE_SIMPLE_ANIMATION_DRIVER"))
        qputenv("QSG_USE_SIMPLE_ANIMATION_DRIVER", "1");
    app.installEventFilter(new Limiter(&app));
}

#endif
