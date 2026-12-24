#pragma once

#include "device.h"

#include <QtCore/QHash>
#include <QtCore/QVariant>
#include <QtDBus/QDBusVariant>

class Portal : public QObject
{
    Q_OBJECT

public:
    explicit Portal(Device* device);

    QString fontOf(bool mono) const;

private slots:
    void changed(const QString& space, const QString& key, const QDBusVariant& value);

private:
    void read(const QString& space, const QString& key, const QString& method);
    void take(const QString& space, const QString& key, QVariant value);
    void tell();

    Device* m_device;
    QHash<QString, QVariant> m_said;
};
