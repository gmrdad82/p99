#include "device.h"

#include <QtCore/QAbstractNativeEventFilter>
#include <QtCore/QCoreApplication>
#include <QtCore/QSettings>

#include <qt_windows.h>

namespace {
void read(Device* device)
{
    const QSettings look(QStringLiteral("HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize"), QSettings::NativeFormat);
    device->takeDark(look.value(QStringLiteral("AppsUseLightTheme"), 1).toInt() == 0);
    const QSettings ease(QStringLiteral("HKEY_CURRENT_USER\\Software\\Microsoft\\Accessibility"), QSettings::NativeFormat);
    device->takeTextScale(ease.value(QStringLiteral("TextScaleFactor"), 100).toInt() / 100.0);
    BOOL moves = TRUE;
    SystemParametersInfoW(SPI_GETCLIENTAREAANIMATION, 0, &moves, 0);
    device->takeStillMotion(!moves);
    device->takeFonts();
}

class Settings : public QAbstractNativeEventFilter
{
public:
    explicit Settings(Device* device)
        : m_device(device)
    {
    }

    bool nativeEventFilter(const QByteArray&, void* message, qintptr*) override
    {
        const UINT said = static_cast<MSG*>(message)->message;
        if (said == WM_SETTINGCHANGE || said == WM_THEMECHANGED)
            QMetaObject::invokeMethod(m_device, [device = m_device] { read(device); }, Qt::QueuedConnection);
        return false;
    }

private:
    Device* m_device;
};

Settings* theSettings = nullptr;
}

void Device::watch()
{
    theSettings = new Settings(this);
    QCoreApplication::instance()->installNativeEventFilter(theSettings);
    read(this);
}

void Device::unwatch()
{
    if (QCoreApplication::instance())
        QCoreApplication::instance()->removeNativeEventFilter(theSettings);
    delete theSettings;
    theSettings = nullptr;
}
