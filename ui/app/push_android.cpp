#include "push.h"

#include <QtCore/QCoreApplication>
#include <QtCore/QJniEnvironment>
#include <QtCore/QJniObject>
#include <QtCore/QMetaObject>
#include <QtCore/QPointer>

static QPointer<Push> thePush;
static bool theMethods = false;

static QString textOf(JNIEnv* env, jstring text)
{
    if (!text)
        return {};
    const char* chars = env->GetStringUTFChars(text, nullptr);
    const QString out = QString::fromUtf8(chars);
    env->ReleaseStringUTFChars(text, chars);
    return out;
}

static void p99TokenArrived(JNIEnv* env, jclass, jstring token, jstring name)
{
    const QString text = textOf(env, token);
    const QString model = textOf(env, name);
    QMetaObject::invokeMethod(QCoreApplication::instance(), [text, model] {
        if (thePush && !text.isEmpty())
            emit thePush->tokenArrived(text, QStringLiteral("fcm"), model);
    }, Qt::QueuedConnection);
}

static void p99LinkOpened(JNIEnv* env, jclass, jstring link)
{
    const QString text = textOf(env, link);
    QMetaObject::invokeMethod(QCoreApplication::instance(), [text] {
        if (thePush && text.startsWith(QStringLiteral("p99://card/")))
            emit thePush->opened(text);
    }, Qt::QueuedConnection);
}

static void p99ChallengeArrived(JNIEnv* env, jclass, jstring challenge)
{
    const QString text = textOf(env, challenge);
    QMetaObject::invokeMethod(QCoreApplication::instance(), [text] {
        if (thePush && !text.isEmpty())
            emit thePush->challengeArrived(text);
    }, Qt::QueuedConnection);
}

Push::Push(QObject* parent)
    : QObject(parent)
{
    thePush = this;
    QJniEnvironment env;
    const JNINativeMethod methods[] = {
        { "tokenArrived", "(Ljava/lang/String;Ljava/lang/String;)V", reinterpret_cast<void*>(p99TokenArrived) },
        { "linkOpened", "(Ljava/lang/String;)V", reinterpret_cast<void*>(p99LinkOpened) },
        { "challengeArrived", "(Ljava/lang/String;)V", reinterpret_cast<void*>(p99ChallengeArrived) },
    };
    theMethods = env.registerNativeMethods("com/pitomd/p99/P99Push", methods, 3);
    if (!theMethods)
        qWarning("push: the Android side of push is missing");
}

Push::~Push()
{
    if (thePush == this)
        thePush = nullptr;
}

void Push::attach()
{
    if (!theMethods)
        return;
    const QJniObject context = QNativeInterface::QAndroidApplication::context();
    QJniObject::callStaticMethod<void>("com/pitomd/p99/P99Push", "attach", "(Landroid/content/Context;)V", context.object());
}

void Push::ask()
{
    if (!theMethods)
        return;
    const QJniObject context = QNativeInterface::QAndroidApplication::context();
    QJniObject::callStaticMethod<void>("com/pitomd/p99/P99Push", "ask", "(Landroid/content/Context;)V", context.object());
}

void Push::badge(const QString& counts)
{
    if (!theMethods)
        return;
    const QJniObject context = QNativeInterface::QAndroidApplication::context();
    QJniObject::callStaticMethod<void>("com/pitomd/p99/P99Push", "badges", "(Landroid/content/Context;Ljava/lang/String;)V", context.object(), QJniObject::fromString(counts).object<jstring>());
}

void Push::seen(const QString& space, const QString& key)
{
    if (!theMethods)
        return;
    const QJniObject context = QNativeInterface::QAndroidApplication::context();
    QJniObject::callStaticMethod<void>("com/pitomd/p99/P99Push", "seen", "(Landroid/content/Context;Ljava/lang/String;Ljava/lang/String;)V", context.object(),
        QJniObject::fromString(space).object<jstring>(), QJniObject::fromString(key).object<jstring>());
}
