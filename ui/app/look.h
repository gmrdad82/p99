#pragma once

#include <QtCore/QObject>
#include <QtCore/QVariant>
#include <QtDBus/QDBusVariant>

class Look : public QObject
{
    Q_OBJECT
    Q_PROPERTY(int scheme READ scheme NOTIFY schemeChanged)

public:
    explicit Look(QObject* parent = nullptr);

    int scheme() const { return m_scheme; }
    static int schemeOf(QVariant value);

signals:
    void schemeChanged();

private slots:
    void changed(const QString& space, const QString& key, const QDBusVariant& value);

private:
    void take(int scheme);
    void read(const QString& method);

    int m_scheme = 0;
};
