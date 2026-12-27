#include "voice.h"

#include <QtCore/QCoreApplication>
#include <QtCore/QJniEnvironment>
#include <QtCore/QJniObject>
#include <QtCore/QMetaObject>
#include <QtCore/QPermissions>
#include <QtCore/QPointer>

namespace {
const char* const Side = "com/pitomd/p99/P99Voice";
enum Told { Over, Broken, Interrupted };
QPointer<Voice> theVoice;

void p99VoiceTold(JNIEnv*, jclass, jint what)
{
    QMetaObject::invokeMethod(QCoreApplication::instance(), [what] {
        if (!theVoice)
            return;
        if (what == Over) {
            theVoice->over();
        } else if (what == Broken) {
            theVoice->broken();
        } else {
            theVoice->finish();
            theVoice->pause();
        }
    }, Qt::QueuedConnection);
}

class AndroidVoice : public VoiceSide
{
public:
    explicit AndroidVoice(Voice* voice) : m_voice(voice) { theVoice = voice; }

    ~AndroidVoice() override
    {
        QJniObject::callStaticMethod<jboolean>(Side, "finish", "()Z");
        QJniObject::callStaticMethod<void>(Side, "pause", "()V");
    }

    void ask(std::function<void(bool)> then) override
    {
        const QMicrophonePermission microphone;
        switch (qApp->checkPermission(microphone)) {
        case Qt::PermissionStatus::Granted: return then(true);
        case Qt::PermissionStatus::Denied: return then(false);
        case Qt::PermissionStatus::Undetermined: break;
        }
        qApp->requestPermission(microphone, m_voice, [then](const QPermission& answer) {
            then(answer.status() == Qt::PermissionStatus::Granted);
        });
    }

    bool record(const QString& file) override
    {
        const QJniObject context = QNativeInterface::QAndroidApplication::context();
        return QJniObject::callStaticMethod<jboolean>(Side, "record", "(Landroid/content/Context;Ljava/lang/String;II)Z", context.object(),
            QJniObject::fromString(file).object<jstring>(), jint(Voice::Rate), jint(Voice::Bits));
    }

    void finish(std::function<void(bool)> then) override
    {
        then(QJniObject::callStaticMethod<jboolean>(Side, "finish", "()Z"));
    }

    bool play(const QString& file, const QString&, int from) override
    {
        const QJniObject context = QNativeInterface::QAndroidApplication::context();
        return QJniObject::callStaticMethod<jboolean>(Side, "play", "(Landroid/content/Context;Ljava/lang/String;I)Z", context.object(),
            QJniObject::fromString(file).object<jstring>(), jint(from));
    }

    void pause() override { QJniObject::callStaticMethod<void>(Side, "pause", "()V"); }

    int at() override { return QJniObject::callStaticMethod<jint>(Side, "at", "()I"); }

private:
    Voice* m_voice;
};
}

std::unique_ptr<VoiceSide> VoiceSide::make(Voice* voice)
{
    QJniEnvironment env;
    const JNINativeMethod methods[] = { { "told", "(I)V", reinterpret_cast<void*>(p99VoiceTold) } };
    if (!env.registerNativeMethods(Side, methods, 1)) {
        qWarning("voice: the Android side of voice notes is missing");
        return nullptr;
    }
    return std::make_unique<AndroidVoice>(voice);
}
