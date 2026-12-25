#include "limiter.h"

#include <QtCore/QElapsedTimer>
#include <QtCore/QEvent>
#include <QtCore/QTimer>
#include <QtGui/QGuiApplication>
#include <QtGui/QWindow>

#include <cstdio>

class Moving : public QWindow {
public:
    int frames = 0;
    bool moves = true;

protected:
    bool event(QEvent* event) override
    {
        if (event->type() == QEvent::UpdateRequest) {
            ++frames;
            if (moves)
                QCoreApplication::postEvent(this, new QEvent(QEvent::UpdateRequest));
        }
        return QWindow::event(event);
    }
};

int failed = 0;

void check(bool good, const char* what, int frames, qint64 ms)
{
    std::printf("%s: %s (%d frames in %lld ms)\n", good ? "PASS" : "FAIL", what, frames, static_cast<long long>(ms));
    failed += good ? 0 : 1;
}

int main(int argc, char* argv[])
{
    QGuiApplication app(argc, argv);
    limitFrames(app);
    Moving front;
    Moving behind;
    behind.show();
    front.show();
    front.requestActivate();
    QTimer::singleShot(100, &app, [&] {
        if (!front.isActive() || behind.isActive()) {
            check(false, "one window is in front", 0, 0);
            app.exit(1);
            return;
        }
        front.requestUpdate();
        behind.requestUpdate();
        auto* clock = new QElapsedTimer;
        clock->start();
        QTimer::singleShot(600, &app, [&, clock] {
            const qint64 ms = clock->elapsed();
            check(front.frames > 1 && front.frames <= ms * 120 / 1000 + 2, "the window in front draws at most 120 times a second", front.frames, ms);
            check(behind.frames > 1 && behind.frames <= ms * 30 / 1000 + 2, "a window behind draws at most 30 times a second", behind.frames, ms);
            front.moves = behind.moves = false;
            QTimer::singleShot(100, &app, [&, clock] {
                front.frames = behind.frames = 0;
                clock->start();
                QTimer::singleShot(200, &app, [&, clock] {
                    check(front.frames + behind.frames == 0, "a still window draws nothing", front.frames + behind.frames, clock->elapsed());
                    app.exit(failed ? 1 : 0);
                });
            });
        });
    });
    return app.exec();
}
