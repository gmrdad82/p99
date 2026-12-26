#include "instance.h"

#include <QtCore/QCoreApplication>
#include <QtCore/QElapsedTimer>

#include <cstdio>

int failed = 0;

void check(bool good, const char* what)
{
    std::printf("%s: %s\n", good ? "PASS" : "FAIL", what);
    failed += good ? 0 : 1;
}

int main(int argc, char* argv[])
{
    QCoreApplication app(argc, argv);
    if (argc < 2)
        return 2;
    const QString name = QString::fromLocal8Bit(argv[1]);
    const QString first = QStringLiteral("p99://card/juniper/BUG-12");
    const QString second = QStringLiteral("p99://card/studio/TSK-5");
    Instance running(name);
    running.listen();
    int raised = 0;
    QStringList linked;
    QObject::connect(&running, &Instance::raised, [&] { ++raised; });
    QObject::connect(&running, &Instance::linked, [&](const QString& link) { linked << link; });
    const auto start = [&](const QStringList& links) {
        const int before = raised;
        Instance started(name);
        const bool handed = started.handedOver(links);
        QElapsedTimer clock;
        clock.start();
        while (raised == before && clock.elapsed() < 3000)
            QCoreApplication::processEvents(QEventLoop::AllEvents, 20);
        return handed && raised == before + 1;
    };
    bool heard = true;
    for (int i = 0; i < 3; ++i)
        heard = start({ first }) && heard;
    check(heard && linked == QStringList({ first, first, first }), "the same link arrives each of three times");
    linked.clear();
    check(start({ first }) && start({ second }) && linked == QStringList({ first, second }), "another link after it arrives as itself");
    linked.clear();
    check(start({}) && linked.isEmpty(), "a plain start brings the window forward and carries no link");
    return failed ? 1 : 0;
}
