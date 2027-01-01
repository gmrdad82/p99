#pragma once

#include <QtCore/QObject>
#include <QtCore/QString>
#include <QtCore/QStringList>

class Device : public QObject
{
    Q_OBJECT
    Q_PROPERTY(bool dark READ dark NOTIFY darkChanged)
    Q_PROPERTY(qreal textScale READ textScale NOTIFY textScaleChanged)
    Q_PROPERTY(bool stillMotion READ stillMotion NOTIFY stillMotionChanged)
    Q_PROPERTY(QString systemFont READ systemFont NOTIFY systemFontChanged)
    Q_PROPERTY(QString systemMono READ systemMono NOTIFY systemMonoChanged)

public:
    explicit Device(QObject* parent = nullptr);
    ~Device() override;

    bool dark() const { return m_dark; }
    qreal textScale() const { return m_textScale; }
    bool stillMotion() const { return m_stillMotion; }
    QString systemFont() const;
    QString systemMono() const;

    Q_INVOKABLE void bars(bool dark);
    Q_INVOKABLE void leave();

    void takeDark(bool dark);
    void takeTextScale(qreal scale);
    void takeStillMotion(bool still);
    void takeFonts();

signals:
    void back();
    void darkChanged();
    void textScaleChanged();
    void stillMotionChanged();
    void systemFontChanged();
    void systemMonoChanged();

private:
    void watch();
    void unwatch();
    QString family(bool mono) const;

    bool m_dark = false;
    qreal m_textScale = 1.0;
    bool m_stillMotion = false;
    mutable QString m_font;
    mutable QString m_mono;
};
