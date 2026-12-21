#include "instance.h"

#include <QtCore/QtEnvironmentVariables>
#include <QtNetwork/QLocalServer>
#include <QtNetwork/QLocalSocket>

Instance::Instance(const QString& name, QObject* parent)
    : QObject(parent)
    , m_name(name)
{
}

bool Instance::handedOver(const QStringList& links)
{
    QLocalSocket socket;
    socket.connectToServer(m_name);
    if (!socket.waitForConnected(300))
        return false;
    const QByteArray message = (links.isEmpty() ? QStringLiteral("raise") : links.join(QLatin1Char('\n'))).toUtf8() + '\0';
    socket.write(message);
    socket.waitForBytesWritten(500);
    socket.disconnectFromServer();
    return true;
}

void Instance::listen()
{
    m_server = new QLocalServer(this);
    m_server->setSocketOptions(QLocalServer::UserAccessOption);
    if (!m_server->listen(m_name)) {
        QLocalServer::removeServer(m_name);
        if (!m_server->listen(m_name))
            return;
    }
    connect(m_server, &QLocalServer::newConnection, this, [this] {
        while (QLocalSocket* socket = m_server->nextPendingConnection()) {
            auto* buffer = new QByteArray;
            connect(socket, &QLocalSocket::readyRead, socket, [socket, buffer] { buffer->append(socket->readAll()); });
            connect(socket, &QLocalSocket::disconnected, this, [this, socket, buffer] {
                buffer->append(socket->readAll());
                const QString text = QString::fromUtf8(*buffer).remove(QChar(0)).trimmed();
                delete buffer;
                socket->deleteLater();
                emit raised();
                if (text.isEmpty() || text == QStringLiteral("raise"))
                    return;
                for (const QString& link : text.split(QLatin1Char('\n'), Qt::SkipEmptyParts))
                    emit linked(link.trimmed());
            });
        }
    });
}

void Instance::activation(const QString& token)
{
    if (!token.isEmpty())
        qputenv("XDG_ACTIVATION_TOKEN", token.toUtf8());
}
