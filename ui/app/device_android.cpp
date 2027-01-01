#include "device.h"

#include <QtCore/QCoreApplication>
#include <QtCore/QHash>
#include <QtCore/QJniEnvironment>
#include <QtCore/QJniObject>
#include <QtCore/QMetaObject>
#include <QtCore/QPointer>
#include <QtGui/QFontDatabase>
#include <QtGui/QGuiApplication>
#include <QtGui/QScreen>
#include <QtGui/QWindow>

#include <qpa/qplatformscreen.h>
#include <qpa/qplatformwindow.h>
#include <qpa/qwindowsysteminterface.h>

namespace {
const char* const Side = "com/pitomd/p99/P99Device";
QPointer<Device> theDevice;

void fitTheScreen()
{
    QScreen* screen = QGuiApplication::primaryScreen();
    const QJniObject context = QNativeInterface::QAndroidApplication::context();
    const QJniObject metrics = context.callObjectMethod("getApplicationContext", "()Landroid/content/Context;")
                                   .callObjectMethod("getResources", "()Landroid/content/res/Resources;")
                                   .callObjectMethod("getDisplayMetrics", "()Landroid/util/DisplayMetrics;");
    if (!screen || !metrics.isValid())
        return;
    const qreal density = metrics.getField<jfloat>("density");
    QJniObject::callStaticMethod<void>("org/qtproject/qt/android/QtDisplayManager", "handleScreenDensityChanged", "(D)V", jdouble(density));
    const QDpi dpi = screen->handle()->logicalDpi();
    QWindowSystemInterface::handleScreenLogicalDotsPerInchChange(screen, dpi.first, dpi.second);
    const QWindowList windows = QGuiApplication::topLevelWindows();
    for (QWindow* window : windows) {
        if (window->handle())
            QWindowSystemInterface::handleGeometryChange(window, window->handle()->geometry());
    }
}

void p99DeviceChanged(JNIEnv*, jclass, jboolean dark, jfloat scale, jboolean still)
{
    QMetaObject::invokeMethod(QCoreApplication::instance(), [dark, scale, still] {
        if (!theDevice)
            return;
        fitTheScreen();
        theDevice->takeDark(dark);
        theDevice->takeTextScale(qRound(scale * 1000) / 1000.0);
        theDevice->takeStillMotion(still);
        theDevice->takeFonts();
    }, Qt::QueuedConnection);
}

void p99DeviceBack(JNIEnv*, jclass)
{
    QMetaObject::invokeMethod(QCoreApplication::instance(), [] {
        if (theDevice)
            emit theDevice->back();
    }, Qt::QueuedConnection);
}

QString loaded(const QString& file)
{
    static QHash<QString, QString> known;
    if (known.contains(file))
        return known.value(file);
    const QStringList families = QFontDatabase::applicationFontFamilies(QFontDatabase::addApplicationFont(file));
    const QString name = families.isEmpty() ? QString() : families.constFirst();
    known.insert(file, name);
    return name;
}
}

void Device::watch()
{
    theDevice = this;
    QJniEnvironment env;
    const JNINativeMethod methods[] = { { "changed", "(ZFZ)V", reinterpret_cast<void*>(p99DeviceChanged) }, { "back", "()V", reinterpret_cast<void*>(p99DeviceBack) } };
    if (!env.registerNativeMethods(Side, methods, 2)) {
        qWarning("device: the Android side of the device is missing");
        return;
    }
    const QJniObject context = QNativeInterface::QAndroidApplication::context();
    m_dark = QJniObject::callStaticMethod<jboolean>(Side, "dark", "(Landroid/content/Context;)Z", context.object());
    m_textScale = qRound(QJniObject::callStaticMethod<jfloat>(Side, "textScale", "(Landroid/content/Context;)F", context.object()) * 1000) / 1000.0;
    m_stillMotion = QJniObject::callStaticMethod<jboolean>(Side, "still", "(Landroid/content/Context;)Z", context.object());
    QJniObject::callStaticMethod<void>(Side, "watch", "(Landroid/content/Context;)V", context.object());
}

void Device::unwatch()
{
    if (theDevice == this)
        theDevice = nullptr;
}

void Device::bars(bool dark)
{
    const QJniObject context = QNativeInterface::QAndroidApplication::context();
    QJniObject::callStaticMethod<void>(Side, "bars", "(Landroid/content/Context;Z)V", context.object(), jboolean(dark));
}

void Device::leave()
{
    const QJniObject context = QNativeInterface::QAndroidApplication::context();
    QJniObject::callStaticMethod<void>(Side, "leave", "(Landroid/content/Context;)V", context.object());
}

QString Device::family(bool mono) const
{
    const QJniObject context = QNativeInterface::QAndroidApplication::context();
    const QJniObject files = QJniObject::callStaticObjectMethod(Side, "fontFiles", "(Landroid/content/Context;Z)Ljava/lang/String;", context.object(), jboolean(mono));
    QString first;
    const QStringList paths = files.toString().split(QLatin1Char('\n'), Qt::SkipEmptyParts);
    for (const QString& path : paths) {
        const QString name = loaded(path);
        if (first.isEmpty())
            first = name;
    }
    if (!first.isEmpty())
        return first;
    return QFontDatabase::systemFont(mono ? QFontDatabase::FixedFont : QFontDatabase::GeneralFont).family();
}
