#include "guard.h"

#if defined(Q_OS_ANDROID)
#include <QtCore/QJniObject>
#include <QtCore/QCoreApplication>
#include <QtCore/QJniEnvironment>
#include <QtCore/QPointer>
#endif

Guard::Guard(QObject* parent)
    : QObject(parent)
{
    watchKeyboard();
}

#if defined(Q_OS_ANDROID)
static QPointer<Guard> p99Watcher;

static void p99KeyboardMoved(JNIEnv*, jclass, jint x, jint y, jint width, jint height)
{
    const QRectF rect(x, y, width, height);
    QMetaObject::invokeMethod(QCoreApplication::instance(), [rect] {
        if (p99Watcher)
            emit p99Watcher->keyboardMoved(rect);
    }, Qt::QueuedConnection);
}

void Guard::watchKeyboard()
{
    p99Watcher = this;
    QJniEnvironment env;
    const JNINativeMethod methods[] = { { "keyboardMoved", "(IIII)V", reinterpret_cast<void*>(p99KeyboardMoved) } };
    if (!env.registerNativeMethods("com/pitomd/p99/P99Guard", methods, 1))
        return;
    const QJniObject context = QNativeInterface::QAndroidApplication::context();
    QJniObject::callStaticMethod<void>("com/pitomd/p99/P99Guard", "watchKeyboard", "(Landroid/content/Context;)V", context.object());
    QJniObject::callStaticMethod<void>("com/pitomd/p99/P99Guard", "fastestRefresh", "(Landroid/content/Context;)V", context.object());
}

void Guard::oneTimeCode()
{
    const QJniObject context = QNativeInterface::QAndroidApplication::context();
    QJniObject::callStaticMethod<void>("com/pitomd/p99/P99Guard", "oneTimeCode", "(Landroid/content/Context;)V", context.object());
}

void Guard::secretShown(bool shown)
{
    const QJniObject context = QNativeInterface::QAndroidApplication::context();
    QJniObject::callStaticMethod<void>("com/pitomd/p99/P99Guard", "secretShown", "(Landroid/content/Context;Z)V", context.object(), jboolean(shown));
}
#elif !defined(Q_OS_IOS)
void Guard::oneTimeCode()
{
}

void Guard::secretShown(bool)
{
}
#endif

#if !defined(Q_OS_IOS)
QVariantList Guard::corner(QWindow*)
{
    return { 0.0, 0.0 };
}
#endif

#if !defined(Q_OS_IOS) && !defined(Q_OS_ANDROID)
void Guard::watchKeyboard()
{
}
#endif
