#include "device_linux.h"

#include <QtDBus/QDBusConnection>
#include <QtDBus/QDBusMessage>
#include <QtDBus/QDBusPendingCallWatcher>
#include <QtGui/QFontDatabase>
#include <QtGui/QGuiApplication>
#include <QtGui/QStyleHints>

namespace {
const QString Service = QStringLiteral("org.freedesktop.portal.Desktop");
const QString Path = QStringLiteral("/org/freedesktop/portal/desktop");
const QString Settings = QStringLiteral("org.freedesktop.portal.Settings");
const QString Appearance = QStringLiteral("org.freedesktop.appearance");
const QString Desktop = QStringLiteral("org.gnome.desktop.interface");
const QString Scheme = QStringLiteral("color-scheme");
const QString Reduced = QStringLiteral("reduced-motion");
const QString Animations = QStringLiteral("enable-animations");
const QString Scale = QStringLiteral("text-scaling-factor");
const QString Font = QStringLiteral("font-name");
const QString Mono = QStringLiteral("monospace-font-name");

Portal* thePortal = nullptr;

QString slot(const QString& space, const QString& key)
{
    return space + QLatin1Char('/') + key;
}
}

Portal::Portal(Device* device)
    : QObject(device)
    , m_device(device)
{
    connect(QGuiApplication::styleHints(), &QStyleHints::colorSchemeChanged, this, &Portal::tell);
    QDBusConnection bus = QDBusConnection::sessionBus();
    if (!bus.isConnected())
        return;
    bus.connect(Service, Path, Settings, QStringLiteral("SettingChanged"), this,
                SLOT(changed(QString, QString, QDBusVariant)));
    const QString once = QStringLiteral("ReadOne");
    read(Appearance, Scheme, once);
    read(Appearance, Reduced, once);
    for (const QString& key : { Animations, Scale, Font, Mono })
        read(Desktop, key, once);
}

void Portal::take(const QString& space, const QString& key, QVariant value)
{
    while (value.metaType() == QMetaType::fromType<QDBusVariant>())
        value = value.value<QDBusVariant>().variant();
    if (space != Appearance && space != Desktop)
        return;
    m_said.insert(slot(space, key), value);
    tell();
}

void Portal::tell()
{
    const uint scheme = m_said.value(slot(Appearance, Scheme)).toUInt();
    m_device->takeDark(scheme == 1 || (scheme != 2 && QGuiApplication::styleHints()->colorScheme() == Qt::ColorScheme::Dark));
    m_device->takeStillMotion(m_said.value(slot(Appearance, Reduced)).toUInt() == 1 || !m_said.value(slot(Desktop, Animations), true).toBool());
    m_device->takeTextScale(m_said.value(slot(Desktop, Scale), 1.0).toDouble());
    m_device->takeFonts();
}

QString Portal::fontOf(bool mono) const
{
    const QString said = m_said.value(slot(Desktop, mono ? Mono : Font)).toString();
    if (said.isEmpty())
        return {};
    QStringList words = said.split(QLatin1Char(' '), Qt::SkipEmptyParts);
    bool size = false;
    words.constLast().toDouble(&size);
    if (size)
        words.removeLast();
    while (!words.isEmpty()) {
        const QString name = words.join(QLatin1Char(' '));
        if (QFontDatabase::hasFamily(name))
            return name;
        words.removeLast();
    }
    return {};
}

void Portal::read(const QString& space, const QString& key, const QString& method)
{
    QDBusMessage ask = QDBusMessage::createMethodCall(Service, Path, Settings, method);
    ask << space << key;
    auto* watch = new QDBusPendingCallWatcher(QDBusConnection::sessionBus().asyncCall(ask, 2000), this);
    connect(watch, &QDBusPendingCallWatcher::finished, this, [this, space, key, method](QDBusPendingCallWatcher* call) {
        const QDBusMessage answer = call->reply();
        call->deleteLater();
        if (answer.type() == QDBusMessage::ReplyMessage && !answer.arguments().isEmpty()) {
            take(space, key, answer.arguments().constFirst());
            return;
        }
        if (method == QStringLiteral("ReadOne"))
            read(space, key, QStringLiteral("Read"));
    });
}

void Portal::changed(const QString& space, const QString& key, const QDBusVariant& value)
{
    take(space, key, value.variant());
}

void Device::watch()
{
    thePortal = new Portal(this);
}

void Device::unwatch()
{
    thePortal = nullptr;
}

QString Device::family(bool mono) const
{
    const QString said = thePortal ? thePortal->fontOf(mono) : QString();
    if (!said.isEmpty())
        return said;
    return QFontDatabase::systemFont(mono ? QFontDatabase::FixedFont : QFontDatabase::GeneralFont).family();
}
