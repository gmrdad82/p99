#pragma once

#include <QtCore/QObject>
#include <QtCore/QString>
#include <QtCore/QStringList>

class QLocalServer;

class Instance : public QObject
{
    Q_OBJECT

public:
    explicit Instance(const QString& name, QObject* parent = nullptr);

    bool handedOver(const QStringList& links);
    void listen();
    Q_INVOKABLE void activation(const QString& token);

signals:
    void linked(const QString& link);
    void raised();

private:
    QString m_name;
    QLocalServer* m_server = nullptr;
};
