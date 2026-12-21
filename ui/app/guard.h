#pragma once

#include <QtCore/QObject>
#include <QtCore/QRectF>
#include <QtCore/QVariantList>

class QWindow;

class Guard : public QObject
{
    Q_OBJECT

public:
    explicit Guard(QObject* parent = nullptr);

    Q_INVOKABLE void oneTimeCode();
    Q_INVOKABLE void secretShown(bool shown);
    Q_INVOKABLE QVariantList corner(QWindow* window);

signals:
    void keyboardMoved(QRectF rect);

private:
    void watchKeyboard();
};
