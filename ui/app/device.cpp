#include "device.h"

#include <QtCore/QtMath>
#include <QtGui/QFontDatabase>
#include <QtGui/QGuiApplication>
#include <QtGui/QStyleHints>

Device::Device(QObject* parent)
    : QObject(parent)
{
    m_dark = QGuiApplication::styleHints()->colorScheme() == Qt::ColorScheme::Dark;
    watch();
}

Device::~Device()
{
    unwatch();
}

void Device::takeDark(bool dark)
{
    if (dark == m_dark)
        return;
    m_dark = dark;
    emit darkChanged();
}

void Device::takeTextScale(qreal scale)
{
    if (!qIsFinite(scale) || scale <= 0)
        return;
    scale = qBound(0.5, scale, 4.0);
    if (qFuzzyCompare(scale, m_textScale))
        return;
    m_textScale = scale;
    emit textScaleChanged();
}

void Device::takeStillMotion(bool still)
{
    if (still == m_stillMotion)
        return;
    m_stillMotion = still;
    emit stillMotionChanged();
}

void Device::takeFonts()
{
    if (!m_font.isEmpty()) {
        const QString now = family(false);
        if (now != m_font) {
            m_font = now;
            emit systemFontChanged();
        }
    }
    if (!m_mono.isEmpty()) {
        const QString now = family(true);
        if (now != m_mono) {
            m_mono = now;
            emit systemMonoChanged();
        }
    }
}

QString Device::systemFont() const
{
    if (m_font.isEmpty())
        m_font = family(false);
    return m_font;
}

QString Device::systemMono() const
{
    if (m_mono.isEmpty())
        m_mono = family(true);
    return m_mono;
}

#if !defined(Q_OS_ANDROID)
void Device::bars(bool)
{
}

void Device::leave()
{
}
#endif

#if !defined(Q_OS_ANDROID) && !defined(P99_PORTAL)
QString Device::family(bool mono) const
{
    return QFontDatabase::systemFont(mono ? QFontDatabase::FixedFont : QFontDatabase::GeneralFont).family();
}
#endif
