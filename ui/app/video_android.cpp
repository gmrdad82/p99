#include "video.h"

#include <QtCore/QCoreApplication>
#include <QtCore/QJniEnvironment>
#include <QtCore/QJniObject>
#include <QtCore/QMetaObject>
#include <QtCore/QPointer>

namespace {
const char* const Side = "com/pitomd/p99/P99Video";
QPointer<Video> theVideo;
QUrl theFile;

void p99VideoRefused(JNIEnv*, jclass)
{
    QMetaObject::invokeMethod(QCoreApplication::instance(), [] {
        if (theVideo)
            emit theVideo->refused(theFile);
    }, Qt::QueuedConnection);
}

bool heard()
{
    QJniEnvironment env;
    const JNINativeMethod methods[] = { { "refused", "()V", reinterpret_cast<void*>(p99VideoRefused) } };
    return env.registerNativeMethods(Side, methods, 1);
}
}

void Video::play(const QUrl& file, const QString&)
{
    static const bool ready = heard();
    if (!ready) {
        emit refused(file);
        return;
    }
    theVideo = this;
    theFile = file;
    const QJniObject activity = QNativeInterface::QAndroidApplication::context();
    QJniObject::callStaticMethod<void>(Side, "play", "(Landroid/app/Activity;Ljava/lang/String;)V", activity.object(),
        QJniObject::fromString(file.toLocalFile()).object<jstring>());
}
